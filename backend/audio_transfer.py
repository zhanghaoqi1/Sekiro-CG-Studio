"""Portable native FMOD event dependency transfer; never changes installed banks.

Event/layer/config/encoded wave bytes are retained. Only names and dependency
indices change. Unmapped formats fail closed rather than flattening to a WAV.
"""
from pathlib import Path, PurePosixPath
from collections import Counter
import copy, hashlib, re, struct
from audio_resolver import changed_audio
def detach_changed_audio(event):
 if event.get('kind')=='sound' and changed_audio(event.get('audioDependency'),event.get('resourceId'),event.get('soundType',1)):
  del event['audioDependency']

from audio_resolver import resolve_event, sound_roots, effective_files, decrypt_prefix, event_name

def sha(data):return hashlib.sha256(data).hexdigest()
def u(data,p=0):return struct.unpack_from('<I',data,p)[0]
def word(n):return struct.pack('<I',n)
def text(s):
 b=s.encode('utf-8')+b'\0';return word(len(b))+b
def fail(message):raise ValueError('声音文件移植：'+message)

class Reader:
 def __init__(self,data):self.data=data;self.p=0
 def skip(self,n):
  if n<0 or self.p+n>len(self.data):fail('FEV 数据不完整或版本不受支持；请保留原始 FEV/FSB')
  self.p+=n
 def num(self,size=4):
  p=self.p;self.skip(size);return int.from_bytes(self.data[p:self.p],'little')
 def string(self):
  n=self.num();p=self.p;self.skip(n);return self.data[p:self.p].rstrip(b'\0').decode('utf-8')

def chunks(data,start,end):
 rows=[]
 while start<end:
  if start+8>end:fail('RIFF 头损坏')
  size=u(data,start+4);stop=start+8+size
  if stop>end:fail('RIFF 块越界')
  rows.append((data[start:start+4],data[start+8:stop]));start=stop+(size%2)
 if start!=end:fail('RIFF 对齐错误')
 return rows
def chunk(tag,b):return tag+word(len(b))+b+(b'\0' if len(b)%2 else b'')

class Fev:
 def __init__(self,data):
  if data[:4]!=b'RIFF' or data[8:12]!=b'FEV ' or u(data,4)+8>len(data):fail('仅支持完整 RIFF FEV（FMOD Designer 4.45）')
  end=u(data,4)+8;self.trailing=data[end:];self.outer=chunks(data,12,end);proj=next((v for k,v in self.outer if k==b'LIST'),b'')
  if proj[:4]!=b'PROJ':fail('缺少 PROJ')
  self.order=chunks(proj,4,len(proj));self.parts=dict(self.order)
  s=self.parts[b'STRR'];count=u(s);pool=s[4+count*4:]
  self.strings=[pool[o:pool.index(b'\0',o)].decode('utf-8') for o in struct.unpack_from('<'+'I'*count,s,4)]
  self.lg=self.parts[b'LGCY'];r=Reader(self.lg);self.events=[];self.groups=[];self.categories={};self.category_paths={};self.banks=[]
  r.skip(8);self.project=r.string();n=r.num();languages=r.num() if n else 0
  if languages!=1:fail('多语言声库暂不支持无损合并，请先使用单语言非语音事件')
  for _ in range(n):
   start=r.p;r.skip(8);checksum=r.p;r.skip(12);name=r.string();self.banks.append(dict(name=name,checksum=checksum,raw=self.lg[start:r.p]))
  def category(parents=()):
   start=r.p;name=r.string();r.skip(16);n=r.num();props=self.lg[start:r.p-4];self.categories[name]=props
   self.category_paths[name]=(*parents,name)
   for _ in range(n):category((*parents,name))
  category()
  for _ in range(r.num()):self.group(r,0)
  self.config_pos=r.p;self.configs=[]
  for _ in range(r.num()):
   start=r.p;r.skip(74);self.configs.append(self.lg[start:r.p])
  self.sd_pos=r.p;self.defs=[]
  for _ in range(r.num()):
   start=r.p;name=r.num();config=r.num();waves=[]
   for _ in range(r.num()):
    at=r.p;kind=r.num();weight=r.num()
    if kind==0:
     filename=r.string();bank=r.string();index=r.num();r.skip(4)
     if not bank:
      parts=filename.replace('\\','/').split('/');bank=next((parts[i+1] for i,v in enumerate(parts[:-1]) if v.lower()=='bank'),'')
      declared=[_bank_key(b['name']) for b in self.banks]
      if _bank_key(bank) not in declared and len(declared)==1:bank=self.banks[0]['name']
     waves.append(dict(kind=kind,weight=weight,filename=filename,bank=bank,index=index,raw=self.lg[at:r.p]))
    elif kind==1:r.skip(8);waves.append(dict(kind=kind,raw=self.lg[at:r.p]))
    elif kind in (2,3):waves.append(dict(kind=kind,raw=self.lg[at:r.p]))
    else:fail('未知波形类型 '+str(kind))
   self.defs.append(dict(name=name,config=config,waves=waves,raw=self.lg[start:r.p]))
  self.tail_pos=r.p
  # The untouched reverb/music tail remains in the target. Events do not carry
  # direct reverb indices. Category graphs must match before using a source.
 def indexed(self,r,record):
  p=r.p;n=r.num()
  if n>=len(self.strings):fail('STRR 名称索引越界')
  record['indices'].append(p);return self.strings[n]
 def user(self,r,record):
  name=r.string();kind=r.num();record['counts'][4]+=1;record['counts'][23]+=len(name.encode())+1
  if kind==2:
   v=r.string();record['counts'][24]+=len(v.encode())+1
  else:r.skip(4)
 def group(self,r,depth):
  if depth>40:fail('事件组过深')
  name=r.num();dummy={'counts':Counter(),'indices':[]}
  for _ in range(r.num()):self.user(r,dummy)
  sub=r.num();countpos=r.p;n=r.num()
  for _ in range(sub):self.group(r,depth+1)
  for _ in range(n):self.event(r)
  self.groups.append(dict(name=self.strings[name],countpos=countpos,end=r.p,count=n))
 def event(self,r):
  start=r.p;kind=r.num()
  if kind not in (8,16):fail('未知事件类型 '+str(kind))
  e=dict(start=start,indices=[],sidx=[],points=[],counts=Counter());e['name']=self.indexed(r,e)
  e['counts'][10 if kind==16 else 11]+=1;e['counts'][27]+=len(e['name'].encode())+1
  r.skip(160) # GUID through riff_extra_before_layers, preserving every byte.
  layers=1 if kind==16 else r.num();e['counts'][9]+=layers
  for _ in range(layers):
   if kind==8:r.skip(6)
   instances=r.num(2);envelopes=r.num(2);e['counts'][8]+=instances;e['counts'][6]+=envelopes
   for _ in range(instances):e['sidx'].append(r.p);r.skip(58)
   for _ in range(envelopes):
    r.skip(4);name=r.string();e['counts'][26]+=len(name.encode())+1;r.skip(12);n=r.num();e['counts'][7]+=n
    for _ in range(n):e['points'].append(r.p);r.skip(4)
    r.skip(8)
  if kind==8:
   n=r.num();e['counts'][5]+=n
   for _ in range(n):
    name=self.indexed(r,e);e['counts'][25]+=len(name.encode())+1;r.skip(24);nextra=r.num();r.skip(nextra*4)
   for _ in range(r.num()):self.user(r,e)
  r.skip(4);e['category']=r.string();e['counts'][28]+=len(e['category'].encode())+1
  e['end']=r.p;e['raw']=self.lg[start:r.p];self.events.append(e)
 def write(self,parts):
  order=[k for k,_ in self.order];proj=b'PROJ'+b''.join(chunk(k,parts[k]) for k in [*order,*(k for k in parts if k not in order)])
  body=b'FEV '+b''.join(chunk(k,proj if k==b'LIST' else v) for k,v in self.outer)
  return b'RIFF'+word(len(body))+body+self.trailing

class Fsb:
 def __init__(self,data):
  if data[:4]!=b'FSB5':data=decrypt_prefix(data,len(data))
  if data[:4]!=b'FSB5' or u(data,4)!=1:fail('仅支持 FSB5 v1 原始压缩库')
  n,hs,ns,ds,self.codec=struct.unpack_from('<5I',data,8);self.header=data[:60]
  r=Reader(data);r.skip(60);heads=[]
  for _ in range(n):
   start=r.p;h=r.num(8);more=h&1
   while more:
    c=r.num();r.skip((c>>1)&0xffffff);more=c&1
   heads.append((h,data[start:r.p]))
  if r.p!=60+hs or 60+hs+ns+ds!=len(data):fail('FSB5 样本表长度不匹配')
  names=data[r.p:r.p+ns];offsets=[((h>>6)&0xfffffff)*16 for h,_ in heads]+[ds];base=60+hs+ns;self.rows=[]
  if len(names)<n*4:fail('FSB5 缺少名称表')
  for i,(h,raw) in enumerate(heads):
   o=u(names,i*4);name=names[o:names.index(b'\0',o)]
   if offsets[i]>offsets[i+1]:fail('FSB5 样本偏移无效')
   self.rows.append((name,h,raw,data[base+offsets[i]:base+offsets[i+1]]))
 def write(self):
  heads=bytearray();data=bytearray();pool=bytearray();offsets=[]
  for name,h,raw,payload in self.rows:
   if len(data)%16:fail('压缩样本未按 16 字节对齐')
   h=(h&~(0xfffffff<<6))|((len(data)//16)<<6);heads+=struct.pack('<Q',h)+raw[8:];data+=payload
   offsets.append(len(self.rows)*4+len(pool));pool+=name+b'\0'
  names=b''.join(word(o) for o in offsets)+pool
  names+=b'\0'*((-len(names))%16);header=bytearray(self.header);struct.pack_into('<4I',header,8,len(self.rows),len(heads),len(names),len(data))
  return bytes(header+heads+names+data)

def _sound_events(value):
 if isinstance(value,dict):
  if value.get('kind')=='sound' and 'resourceId' in value:yield value
  else:
   for v in value.values():yield from _sound_events(v)
 elif isinstance(value,list):
  for v in value:yield from _sound_events(v)

def _bank_key(name):return PurePosixPath(name.replace('\\','/')).stem.lower()
def _verified(slot):
 p=Path(slot['dataPath']);b=p.read_bytes()
 if sha(b)!=slot['dataHash']:fail('声音依赖哈希不匹配：'+str(p))
 return b

def resolve_snapshot(q):
 """Preview referenced portable bank files without depending on original paths."""
 from audio_resolver import integer
 dep=q['audioDependency']
 if dep.get('version')!=1:fail('不支持的声音依赖版本')
 if integer(q['id'],'声音 ID')!=dep.get('sourceId') or integer(q['soundType'],'声音类型')!=dep.get('sourceSoundType'):fail('声音 ID/类型已变更，请重新复制声音文件依赖')
 source=Fev(_verified(dep['fev']));matches=[e for e in source.events if e['name']==dep['event']]
 if len(matches)!=1:fail('声音快照中的事件不唯一')
 e=matches[0];ids={struct.unpack_from('<H',source.lg,p)[0] for p in e['sidx']};waves=[];seen=set()
 for sid in sorted(ids):
  for wave in source.defs[sid]['waves']:
   if wave['kind']!=0 or wave.get('weight',1)<=0:continue
   key=(_bank_key(wave['bank']),wave['index'])
   if key not in seen:seen.add(key);waves.append(key)
 variant=integer(q.get('variant',0),'试听变体')
 if not 0<=variant<len(waves):fail('试听变体超出范围，快照包含 '+str(len(waves))+' 个波形')
 bank,sample=waves[variant];slot=next((b for b in dep['banks'] if b['name']==bank),None)
 if slot is None:fail('声音快照缺少波形库 '+bank)
 fsb=Fsb(_verified(slot))
 if not 0<=sample<len(fsb.rows):fail('声音快照样本索引越界')
 return dict(event=source.project+'/'+dep['event'],fev=Path(dep['fev']['dataPath']),bank=Path(slot['dataPath']),sample=sample+1,variant=variant+1,variants=len(waves),layers=e['counts'][9],warnings=[],mode='waveform')

def snapshot_audio(payload,c,cache):
 p=copy.deepcopy(payload)
 if p.get('kind')=='batch':
  for item in p.get('data',{}).get('items',[]):item['payload']=snapshot_audio(item['payload'],c,cache)
  return p
 source=p.get('source',{});files=effective_files(sound_roots(c),'.fsb')
 for event in _sound_events(p.get('data',p)):
  detach_changed_audio(event)
  if not event.get('resourceId'):continue # Unassigned draft cues have no file dependency.
  if event.get('audioDependency'):
   dep=event['audioDependency'];_verified(dep['fev'])
   for slot in dep['banks']:_verified(slot)
   continue
  q=dict(id=event['resourceId'],soundType=event.get('soundType',1),bankHint=event.get('soundBank',''),map=source.get('map',''),character=next((a.get('resourceName','') for a in p.get('actors',[]) if a.get('id')==event.get('owner')),''))
  resolved=resolve_event(q,c,cache);fev=Fev(resolved['fev'].read_bytes());name=event_name(q['soundType'],q['id']);matches=[e for e in fev.events if e['name']==name]
  if len(matches)!=1:fail('事件名称不唯一：'+name)
  indices={struct.unpack_from('<H',fev.lg,pos)[0] for pos in matches[0]['sidx']};banknames=set()
  for index in indices:
   if index>=len(fev.defs):fail('声音定义索引越界')
   for w in fev.defs[index]['waves']:
    if w['kind']==0:banknames.add(_bank_key(w['bank']))
    elif w['kind']==3:fail('程序声音需要游戏回调，不能作为可移植声音文件：'+name)
  def slot(file,**extra):return dict(dataPath=str(file),dataHash=sha(file.read_bytes()),**extra)
  banks=[]
  for bank in sorted(banknames):
   file=files.get(bank+'.fsb')
   if file is None:fail('缺少引用声库 '+bank+'.fsb')
   banks.append(slot(file,name=bank))
  event['audioDependency']=dict(version=1,event=name,fev=slot(resolved['fev']),banks=banks,sourceMap=source.get('map',''),sourceSoundType=q['soundType'],sourceId=q['id'])
 return p

def _strr(strings):
 pool=bytearray();offsets=[]
 for s in strings:offsets.append(len(pool));pool+=s.encode()+b'\0'
 return word(len(strings))+b''.join(word(o) for o in offsets)+pool

def cue_gain(event):
 gain=event.get('gainDb',0)
 if type(gain) not in (float,int) or not -60<=gain<=24:fail('词条音量必须在 -60 到 +24 dB 之间')
 return float(gain)

def event_volume(raw):
 # LGCY 08/10: kind, string index, GUID, linear event volume.
 return struct.unpack_from('<f',raw,24)[0]

def render_gain(e,gain):
 # FMOD Ex clamps per-event linear gain to one. For the 2D one-shot
 # template, parallel identical instances sum in phase in the mixer.
 import math
 volume=event_volume(e['raw'])*10**(gain/20)
 if not math.isfinite(volume) or volume<0:fail('事件音量无效')
 copies=max(1,math.ceil(volume))
 if copies>1:
  raw=e['raw']
  if copies>16 or u(raw)!=8 or u(raw,168)!=1 or len(e['sidx'])!=1 or e['points'] or raw[178:182]!=b'\x01\x00\x00\x00':
   fail('该事件不能安全提升到 0 dB 以上，请使用单层、单采样的声音事件')
 return struct.pack('<f',volume/copies),copies

def append_event(target,fsb,source,dep,newname,gain=0):
 matches=[e for e in source.events if e['name']==dep['event']]
 if len(matches)!=1:fail('源事件不唯一：'+dep['event'])
 e=matches[0]
 # Category gain/pitch/limits must match, otherwise reusing its name changes playback.
 category=e['category'].split('/')[-1]
 path=source.category_paths.get(category)
 if not path or target.category_paths.get(category)!=path or any(source.categories[name]!=target.categories.get(name) for name in path):fail('目标声库缺少相同混音分类 '+e['category']+'，无法保留原始音量/分类行为')
 groups=[g for g in target.groups if g['name']==target.project]
 if len(groups)!=1:fail('目标地图库没有唯一同名事件组 '+target.project)
 g=groups[0];strings=target.strings[:];counts=Counter(e['counts']);counts[27]+=len(newname.encode())-len(e['name'].encode())
 def index(name):
  if name not in strings:strings.append(name)
  return strings.index(name)
 raw=bytearray(e['raw'])
 if gain:
  raw[24:28],copies=render_gain(e,gain)
 for pos in e['indices']:struct.pack_into('<I',raw,pos-e['start'],index(newname if pos==e['start']+4 else source.strings[u(source.lg,pos)]))
 # Event GUID is reissued only for the new event; every playback field retained.
 raw[8:24]=hashlib.md5((dep['fev']['dataHash']+newname).encode()).digest()
 defids=sorted({struct.unpack_from('<H',source.lg,p)[0] for p in e['sidx']});configs=[];defs=[];mapping={};bankcache={};samplemap={};added_names=0;added_files=0;proof=[]
 for oldid in defids:
  if oldid>=len(source.defs):fail('源声音定义索引越界')
  sd=source.defs[oldid];cfg=sd['config']
  if cfg>=len(source.configs):fail('源声音配置索引越界')
  configid=len(target.configs)+len(configs);configs.append(source.configs[cfg]);newid=len(target.defs)+len(defs)
  if newid>65535:fail('目标声音定义超过 65535 项')
  mapping[oldid]=newid;sdname=source.strings[sd['name']];added_names+=len(sdname.encode())+1;counts[32]+=len(sdname.encode())+1;counts[17]+=1
  body=word(index(sdname))+word(configid)+word(len(sd['waves']))
  for w in sd['waves']:
   kind=w['kind'];counts[13+kind]+=1
   if kind==3:fail('不支持程序声音回调移植')
   if kind!=0:body+=w['raw'];continue
   key=_bank_key(w['bank']);sample=w['index'];identity=(key,sample)
   if key not in bankcache:
    slot=next((b for b in dep['banks'] if b['name']==key),None)
    if slot is None:fail('剪贴板缺少声库 '+key)
    bankcache[key]=Fsb(_verified(slot))
   sourcebank=bankcache[key]
   if sourcebank.codec!=fsb.codec:fail('源与目标 FSB 编码不同，不能无损追加；请使用相同编码声库')
   if not 0<=sample<len(sourcebank.rows):fail('FSB 波形索引越界')
   if identity not in samplemap:
    name,h,head,payload=sourcebank.rows[sample];newwave=('cg_'+dep['fev']['dataHash'][:12]+'_'+key+'_'+str(sample)).encode();name=newwave
    # Another transplanted event may already reference this exact sample.
    found=next((i for i,row in enumerate(fsb.rows) if row[0]==name and row[3]==payload and row[2][8:]==head[8:]),None)
    sid=len(fsb.rows) if found is None else found
    samplemap[identity]=(sid,newwave.decode()+'.wav')
    if found is None:fsb.rows.append((name,h,head,payload))
    proof.append(dict(sourceBank=key,sourceSample=sample,targetSample=sid,compressedSha256=sha(payload),bytes=len(payload),expectedPcmSamples=(h>>34)&0x3fffffff))
   sid,filename=samplemap[identity];filename='bank/'+target.banks[0]['name']+'/'+filename;counts[30]+=len(filename.encode())+1;added_files+=len(filename.encode())+1
   body+=word(0)+word(w['weight'])+text(filename)+word(0)+word(sid)+w['raw'][-4:]
  defs.append(body)
 for pos in e['sidx']:struct.pack_into('<H',raw,pos-e['start'],mapping[struct.unpack_from('<H',source.lg,pos)[0]])
 ep=target.parts[b'EPRP'];src_ep=source.parts[b'EPRP'];extra=[];pointmap={}
 for pos in e['points']:
  old=u(source.lg,pos)
  if old>=u(src_ep):fail('EPRP 曲线索引越界')
  if old not in pointmap:pointmap[old]=u(ep)+len(extra);extra.append(src_ep[4+12*old:16+12*old])
  struct.pack_into('<I',raw,pos-e['start'],pointmap[old])
 if gain and copies>1:
  # Duplicate only after all relative indices have been remapped.
  struct.pack_into('<I',raw,168,copies)
  raw[240:240]=raw[172:240]*(copies-1)
  counts[9]+=copies-1;counts[8]+=copies-1
 lg=bytearray(target.lg[:g['end']]+raw+target.lg[g['end']:target.config_pos]);struct.pack_into('<I',lg,g['countpos'],g['count']+1)
 struct.pack_into('<II',lg,0,u(lg)+added_names,u(lg,4)+added_files)
 lg+=word(len(target.configs)+len(configs))+b''.join(target.configs+configs)
 lg+=word(len(target.defs)+len(defs))+b''.join(d['raw'] for d in target.defs)+b''.join(defs)+target.lg[target.tail_pos:]
 ob=bytearray(target.parts[b'OBCT'])
 for i in range(u(ob)):
  k=u(ob,4+i*8);struct.pack_into('<I',ob,8+i*8,u(ob,8+i*8)+counts[k])
 parts={**target.parts,b'LGCY':bytes(lg),b'STRR':_strr(strings),b'OBCT':bytes(ob),b'EPRP':word(u(ep)+len(extra))+ep[4:]+b''.join(extra)}
 return Fev(target.write(parts)),fsb,proof

def prepare_project_audio(project,c,cache,output):
 p=copy.deepcopy(project)
 import json
 if p.get('soundProfile')=='EF' and not c.get('soundDirectories'):
  directory=Path(c['gameDirectory'])/'EF'/'sound'
  if directory.is_dir():c=dict(c,soundDirectories=[str(directory)])
 recovered=[]
 try:baseline=json.loads(p.get('native',{}).get('baseline','{}')) if p.get('native') else {}
 except (ValueError,TypeError):baseline={}
 baseline_events={e.get('id') for cut in baseline.get('cuts',[]) for e in cut.get('events',[])}
 for cut in p.get('cuts',[]):
  for event in cut.get('events',[]):
   detach_changed_audio(event)
   native=event.get('native')
   if event.get('kind')!='sound' or not native or native.get('template') or event.get('id') in baseline_events:continue
   fields=native.get('fields',{});expected=dict(seType=event.get('soundType',1),seId=event.get('resourceId'),dmypolyId=event.get('dummy',-1),slotNo=event.get('slot',-1))
   if set(native)<= {'timeline','disposition','fields'} and fields==expected:
    # Old clipboard versions kept foreign timeline numbers without their MQB.
    # Only fully represented, known-field cues can use the standard template.
    del event['native'];recovered.append(event.get('id'))
 # Also repair legacy foreign map cues pasted before dependency snapshots existed.
 region=re.match(r'm\d{2}',str(p.get('map','')).lower())
 for cut in p.get('cuts',[]):
  for e in cut.get('events',[]):
   if e.get('kind')!='sound':continue
   gain=cue_gain(e)
   if gain and not e.get('resourceId'):fail('调节音量后需要有效声音 ID')
   if e.get('audioDependency') or not e.get('resourceId'):continue
   if gain:
    snap=snapshot_audio(dict(data=e,source=dict(map=p.get('map','')),actors=p.get('actors',[])),c,cache)
    e['audioDependency']=snap['data']['audioDependency']
    continue
   if e.get('soundType',1)!=4:continue
   q=dict(id=e['resourceId'],soundType=4,map=p.get('map',''),bankHint=e.get('soundBank',''))
   resolved=resolve_event(q,c,cache)
   if not region or resolved['fev'].stem.lower()!=region[0]:
    snap=snapshot_audio(dict(data=e,source=dict(map=p.get('map','')),actors=p.get('actors',[])),c,cache);e['audioDependency']=snap['data']['audioDependency']
 events=[e for cut in p.get('cuts',[]) for e in cut.get('events',[]) if e.get('kind')=='sound' and e.get('audioDependency')]
 music=[e for e in events if e.get('continuousBgm') and e['soundType']==6]
 if not music:
  return p,_render_bank(p,c,output,events,recovered,4)
 if len(music)!=1 or music[0].get('soundType')!=6:fail('全片配乐应为一个类型 6 的音乐事件')
 report=_render_bank(p,c,output,[e for e in events if not e.get('continuousBgm')],recovered,4)
 score=_render_bank(p,c,output,music,[],6)
 report['musicReadback']=score['readback']
 report.setdefault('gainDb',{}).update(score.get('gainDb',{}))
 for k in ('transferredEvents','reusedEvents','files','mapping','waves'):report[k]+=score[k]
 return p,report

def _render_bank(p,c,output,events,recovered,kind):
 import json
 report=dict(transferredEvents=0,reusedEvents=0,files=[],mapping=[],waves=[],recoveredLegacyCues=recovered,gameTested=False)
 if not events:return report
 region=re.match(r'm[0-9]{2}',str(p.get('map','')).lower())
 if not region:fail('无法识别目标地图；请填写 m10_00 这样的地图编号')
 bank=('s' if kind==6 else '')+region[0]
 roots=sound_roots(c);fevfile=effective_files(roots,'.fev').get(bank+'.fev');fsbfile=effective_files(roots,'.fsb').get(bank+'.fsb')
 if not fevfile or not fsbfile:fail('缺少目标当前有效地图库 '+bank+'.fev/.fsb；请配置完整游戏声音目录')
 target=Fev(fevfile.read_bytes());fsb=Fsb(fsbfile.read_bytes());original_events=[e['raw'] for e in target.events];original_rows=fsb.rows[:]
 if len(target.banks)!=1 or _bank_key(target.banks[0]['name'])!=bank:fail('目标地图含多个或异名 FSB，需要专用合并支持')
 try:registry=json.loads(target.parts.get(b'CGAT',b'{}'))
 except (ValueError,TypeError):fail('目标声库的移植记录损坏')
 if not isinstance(registry,dict):fail('目标声库的移植记录无效')
 original_fev_hash=sha(fevfile.read_bytes());original_fsb_hash=sha(fsbfile.read_bytes())
 expected_volumes={}
 used={e['name'] for e in target.events};assigned={};nextid=int(region[0][1:])*10000000+(950000 if p.get('soundProfile')=='EF' and kind==4 else 999901)
 for e in events:
  dep=e['audioDependency']
  if dep.get('version')!=1:fail('不支持的声音依赖版本')
  if e.get('resourceId')!=dep.get('sourceId') or e.get('soundType',1)!=dep.get('sourceSoundType'):fail('词条 ID/类型已变更，声音文件依赖仍指向旧事件；请重新复制该声音词条')
  gain=cue_gain(e)
  sourcebytes=_verified(dep['fev']);identity=sha(json.dumps([sha(sourcebytes),dep['event'],sorted((b['name'],b['dataHash']) for b in dep['banks'])],sort_keys=True).encode())
  for slot in dep['banks']:_verified(slot)
  if gain:identity=sha((identity+('/gainLayers/' if gain>0 else '/gainDb/')+gain.hex()).encode())
  if identity not in assigned:
   original_same_map=not gain and dep.get('sourceSoundType')==kind and dep['fev']['dataHash']==original_fev_hash and len(dep['banks'])==1 and dep['banks'][0]['dataHash']==original_fsb_hash and dep['event'] in used
   reused=registry.get(identity)
   if original_same_map:assigned[identity]=dep['sourceId'];report['reusedEvents']+=1
   elif isinstance(reused,int) and event_name(kind,reused) in used:assigned[identity]=reused;report['reusedEvents']+=1
   else:
    while event_name(kind,nextid) in used:nextid+=1
    name=event_name(kind,nextid);used.add(name);target,fsb,proof=append_event(target,fsb,Fev(sourcebytes),dep,name,gain);report['waves'].extend(proof);assigned[identity]=nextid;registry[identity]=nextid;nextid+=1;report['transferredEvents']+=1
  e['resourceId']=assigned[identity];e['soundType']=kind;e['soundBank']=bank
  if gain:
   key=event_name(kind,e['resourceId'])
   if key not in expected_volumes:
    ref=next(x for x in Fev(sourcebytes).events if x['name']==dep['event'])
    expected_volumes[key]=render_gain(ref,gain)
   report.setdefault('gainDb',{})[key]=gain
  # The compile copy retains native provenance; MQB patching takes these values.
  report['mapping'].append(dict(eventId=e.get('id'),source=dep['event'],target=event_name(kind,e['resourceId'])))
 # Keep provenance inside the FEV so future exports from the installed bank can
 # reuse events even when the project retains the original source event IDs.
 if report['transferredEvents']:target=Fev(target.write({**target.parts,b'CGAT':json.dumps(registry,sort_keys=True,separators=(',',':')).encode()}))
 final_fev=target.write(target.parts);final_fsb=fsb.write();check_fev=Fev(final_fev);check_fsb=Fsb(final_fsb)
 volumes={x['name']:x['raw'][24:28] for x in check_fev.events}
 verified_events={x['name']:x for x in check_fev.events}
 for name,(value,layers) in expected_volumes.items():
  if layers>1:
   ev=verified_events.get(name)
   if not ev or len(ev['sidx'])!=layers or len({check_fev.lg[pos:pos+2] for pos in ev['sidx']})!=1:fail('增益分层回读错误 '+name)
   report.setdefault('gainLayers',{})[name]=layers
  if volumes.get(name)!=value:fail('音量回读不一致 '+name)
 if [e['raw'] for e in check_fev.events[:len(original_events)]]!=original_events:fail('原有事件字节回读不一致，已取消导出')
 if check_fsb.rows[:len(original_rows)]!=original_rows:fail('原有压缩波形回读不一致，已取消导出')
 for proof in report['waves']:
  if sha(check_fsb.rows[proof['targetSample']][3])!=proof['compressedSha256']:fail('新增压缩波形哈希回读失败，已取消导出')
 report['readback']=dict(originalEvents=len(original_events),finalEvents=len(check_fev.events),originalSamples=len(original_rows),finalSamples=len(check_fsb.rows),originalEventBytesExact=True,originalSampleBytesExact=True,importedCompressedPayloadHashesExact=True)
 sound=Path(output)/'sound';sound.mkdir(parents=True,exist_ok=True)
 for suffix,data in [('.fev',final_fev),('.fsb',final_fsb)]:
  file=sound/(bank+suffix);file.write_bytes(data);report['files'].append(str(file))
 return report
