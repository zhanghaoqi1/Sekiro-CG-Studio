"""Resolve FEV events to referenced FSB waveforms; no FMOD mixer emulation."""
from pathlib import Path,PurePosixPath
import hashlib,json,os,re,struct,subprocess,uuid,tempfile,shutil
ROOT=Path(__file__).resolve().parents[1]
PREFIXES='acfopsmvccg'

def integer(value,label):
 if isinstance(value,bool):raise ValueError(label+' 必须是整数')
 try:n=int(value)
 except (ValueError,TypeError,OverflowError):raise ValueError(label+' 必须是整数') from None
 if isinstance(value,float) and value!=n:raise ValueError(label+' 必须是整数')
 return n

def event_name(kind,sound_id):
 kind=integer(kind,'声音类型');sound_id=integer(sound_id,'声音 ID')
 if not 0<=kind<len(PREFIXES):raise ValueError('不支持的声音类型；支持 0–10，请检查原始词条类型')
 if not 0<=sound_id<=2147483647:raise ValueError('声音 ID 必须在 0–2147483647')
 return PREFIXES[kind]+f'{sound_id:09d}'

def sound_roots(c):
 configured=c.get('soundDirectories',[])
 if isinstance(configured,str):configured=[x.strip() for x in re.split(r'[;\r\n]+',configured) if x.strip()]
 if not isinstance(configured,list) or any(not isinstance(x,str) for x in configured):raise ValueError('声音目录应为路径列表，或用分号分隔的路径')
 game=Path(c.get('gameDirectory',''));roots=[]
 for p in [*[Path(x).expanduser() for x in configured],*[game/base/'sound' for base in ['EFmods','mods','Malevolence','']]]:
  p=p.resolve()
  if p not in roots:roots.append(p)
 return roots

def effective_files(roots,suffix):
 result={}
 for root in roots:
  if root.is_dir():
   for p in sorted(root.iterdir()):
    if p.is_file() and p.suffix.lower()==suffix:result.setdefault(p.name.lower(),p)
 return result

def atomic_json(file,value):
 file.parent.mkdir(parents=True,exist_ok=True);tmp=file.with_name(file.name+'.'+uuid.uuid4().hex+'.tmp')
 try:tmp.write_text(json.dumps(value,ensure_ascii=False),'utf-8');os.replace(tmp,file)
 finally:tmp.unlink(missing_ok=True)

def read_fev_index(file,c,cache):
 exe=Path(c.get('fevIndexer') or ROOT/'runtime/audio/fev-index.exe')
 if not exe.is_absolute():exe=ROOT/exe
 if not exe.is_file():raise ValueError('缺少 FEV 解析工具：'+str(exe)+'；请安装完整声音修复补丁')
 data=file.read_bytes();identity=hashlib.sha256(data+str((exe.stat().st_size,exe.stat().st_mtime_ns)).encode()).hexdigest()
 target=Path(cache)/'audio-index'/('v1-'+identity+'.json')
 if target.is_file():
  try:result=json.loads(target.read_text('utf-8'));assert isinstance(result['events'],list);return result
  except (ValueError,KeyError,AssertionError,TypeError):pass
 try:process=subprocess.run([str(exe)],input=data,capture_output=True,timeout=20,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
 except subprocess.TimeoutExpired:raise ValueError('FEV 解析超时：'+str(file)) from None
 except OSError as e:raise ValueError('无法启动 FEV 解析器：'+str(e)) from e
 if process.returncode:raise ValueError('FEV 解析失败：'+str(file)+'\n'+process.stderr.decode('utf-8',errors='replace')[-1200:])
 try:result=json.loads(process.stdout.decode('utf-8'));assert isinstance(result['events'],list)
 except (ValueError,KeyError,AssertionError,TypeError):raise ValueError('FEV 解析器返回无效索引：'+str(file)) from None
 atomic_json(target,result);return result

def candidate_score(file,q):
 stem=file.stem.lower();owner=re.match(r'c\d{4}',str(q.get('character','')).lower());wanted=event_name(q['soundType'],q['id']);hint=wanted[:5] if wanted[0]=='c' else ''
 region=re.match(r'm\d{2}',str(q.get('map','')).lower());region=region[0] if region else ''
 language=str(q.get('language') or 'jaj').lower()
 return (100 if owner and stem==owner[0] else 0)+(50 if hint and stem==hint else 0)+(20 if region and stem in (region,'s'+region,'v'+region,'v'+region+'_'+language) else 0)+(5 if stem.endswith('_'+language) else 0)

def changed_audio(dep,id_,typ):
 return bool(dep and (dep.get('sourceId',id_)!=id_ or dep.get('sourceSoundType',typ)!=typ))

def resolve_event(q,c,cache):
 if q.get('audioDependency') and not changed_audio(q['audioDependency'],q['id'],q['soundType']):
  from audio_transfer import resolve_snapshot
  return resolve_snapshot(q)
 wanted=event_name(q['soundType'],q['id']);roots=sound_roots(c);fevs=effective_files(roots,'.fev');banks=effective_files(roots,'.fsb');locations='\n'.join(str(p) for p in roots)
 if not fevs:raise ValueError('没有找到 FEV 声音事件库，请检查游戏目录或“声音目录”。已搜索：\n'+locations)
 hint=str(q.get('bankHint') or '').strip().removesuffix('.fev').removesuffix('.fsb').lower()
 if hint and not re.fullmatch(r'[a-z0-9_-]+',hint):raise ValueError('声效库名称只能填写如 c9904、main、sm11，不要填写路径')
 if hint:
  key=hint+'.fev'
  if key not in fevs:raise ValueError('找不到指定事件库 '+key+'。已搜索：\n'+locations)
  fevs={key:fevs[key]}
 matches=[];failures=[]
 for fev in sorted(fevs.values(),key=lambda p:(-candidate_score(p,q),p.name)):
  try:index=read_fev_index(fev,c,cache)
  except ValueError as e:failures.append(str(e));continue
  for event in index['events']:
   if event.get('name')==wanted:matches.append((candidate_score(fev,q),fev,{**event,'_banks':index.get('banks',[])}))
 if not matches:
  message=f'找不到声音事件 {wanted}（类型 {q["soundType"]}，ID {q["id"]}）；已检查 {len(fevs)} 个事件库。'
  if integer(q['id'],'声音 ID')==0:message+='新建词条默认 ID 为 0，请填写实际声音 ID。'
  if failures:message+='\n部分事件库未能解析：\n'+'\n'.join(failures[:3])
  raise ValueError(message+'\n搜索目录：\n'+locations)
 best=max(row[0] for row in matches);matches=[row for row in matches if row[0]==best]
 if len(matches)!=1:raise ValueError('声音事件出现在多个库中，存在歧义；请绑定角色或填写“声效库”：\n'+'\n'.join(str(fev)+' :: '+e['path'] for _,fev,e in matches[:10]))
 _,fev,event=matches[0];waves=[];seen=set()
 for w in event.get('waves',[]):
  if w.get('weight',1)<=0:continue
  key=(w.get('bank',''),w.get('filename',''),w.get('index'))
  if key not in seen:seen.add(key);waves.append(w)
 if not waves:raise ValueError('事件 '+wanted+' 没有可解码的波形引用；可能使用程序音源、振荡器或静音节点')
 variant=integer(q.get('variant',0),'试听变体')
 if not 0<=variant<len(waves):raise ValueError(f'试听变体超出范围；此事件有 {len(waves)} 个波形，请选择 1–{len(waves)}')
 wave=waves[variant];filename=wave.get('filename','').replace('\\','/');parts=PurePosixPath(filename).parts;bank_name=wave.get('bank','').replace('\\','/').split('/')[-1]
 if not bank_name:
  declared=[PurePosixPath(x.replace('\\','/')).stem.lower() for x in event.get('_banks',[])]
  source=next((part for i,part in enumerate(parts) if i>0 and parts[i-1].lower()=='bank'),fev.stem).lower()
  bank_name=source if source in declared else declared[0] if len(declared)==1 else source
 bank_name=PurePosixPath(bank_name).stem.lower()
 language=str(q.get('language') or c.get('soundLanguage') or 'jaj').lower()
 if not re.fullmatch(r'[a-z]{3}',language):raise ValueError('声音语言应为三字母代码，例如 jaj、enu')
 candidates=[bank_name+'.fsb']
 if integer(q['soundType'],'声音类型')==7:candidates.insert(0,bank_name+'_'+language+'.fsb')
 bank=next((banks[n] for n in candidates if n in banks),None)
 if not bank:raise ValueError(f'已找到事件 {event["path"]}，但缺少引用的声音库 {bank_name}.fsb。\n事件库：{fev}\n搜索目录：{locations}')
 if 'index' in wave:sample=integer(wave['index'],'波形索引')+1
 else:
  names=fsb_names(bank.read_bytes());stem=PurePosixPath(filename).stem.lower();hits=[i for i,n in enumerate(names) if PurePosixPath(n.replace('\\','/')).stem.lower()==stem]
  if len(hits)!=1:raise ValueError(f'事件 {event["path"]} 引用波形 {filename}，但在 {bank} 中匹配到 {len(hits)} 项；未使用事件 ID 猜测波形')
  sample=hits[0]+1
 if sample<1:raise ValueError('FEV 波形索引无效')
 return dict(event=event['path'],fev=fev,bank=bank,sample=sample,variant=variant+1,variants=len(waves),layers=event.get('layers',1),warnings=failures[:3],mode='waveform')

# Sekiro's known FSB key and byte transform are also supported by vgmstream:
# https://github.com/vgmstream/vgmstream/blob/master/src/meta/fsb_keys.h
FSB_KEY=b'G0KTrWjS9syqF7vVD6RaVXlFD91gMgkC'
BIT_REVERSE=bytes(int(f'{i:08b}'[::-1],2) for i in range(256))
def decrypt_prefix(data,count):
 return bytes(v^FSB_KEY[i%len(FSB_KEY)] for i,v in enumerate(data[:count].translate(BIT_REVERSE)))

def fsb_names(data):
 if not data.startswith(b'FSB5'):
  head=decrypt_prefix(data,64)
  if not head.startswith(b'FSB5') or len(head)<60:raise ValueError('无法识别只狼 FSB5 声音库')
  version,count,headers,names=struct.unpack_from('<IIII',head,4);end=(60 if version==1 else 64)+headers+names
  if end>len(data) or end>32*1024*1024:raise ValueError('FSB5 名称表长度无效')
  data=decrypt_prefix(data,end)
 start=0 if data.startswith(b'FSB5') else -1
 if start<0 or len(data)<start+60:raise ValueError('声音库不是完整的 FSB5')
 version,count,headers,names=struct.unpack_from('<IIII',data,start+4);header_size=60 if version==1 else 64;name_start=start+header_size+headers;name_end=name_start+names
 if count<1 or count>1000000 or name_end>len(data) or name_start>len(data):raise ValueError('FSB5 表头或长度无效')
 if names==0:return []
 if count*4>names:raise ValueError('FSB5 名称索引不完整')
 result=[]
 for i in range(count):
  offset=struct.unpack_from('<I',data,name_start+i*4)[0];at=name_start+offset;end=data.find(b'\0',at,name_end)
  if offset<count*4 or at>=name_end or end<0:raise ValueError('FSB5 名称索引越界')
  result.append(data[at:end].decode('utf-8',errors='replace'))
 return result

def preview_audio(q,c,cache):
 result=resolve_event(q,c,cache);bank=result['bank'];decoder=Path(c['vgmstream'])
 if not decoder.is_absolute():decoder=ROOT/decoder
 if not decoder.is_file():raise ValueError('请在设置中配置 vgmstream_cmd.exe；当前路径：'+str(decoder))
 identity=hashlib.sha256(bank.read_bytes()).hexdigest();out=Path(cache)/'audio-preview'/f'{identity}_{result["sample"]}.wav';out.parent.mkdir(parents=True,exist_ok=True)
 if not out.is_file():
  tmp=out.with_name('pending-'+uuid.uuid4().hex+'.tmp')
  try:
   # Old vgmstream CLI builds fail on long absolute output paths. Decode in
   # a short temporary cwd, then publish into the application's Unicode cache.
   with tempfile.TemporaryDirectory(prefix='cg-audio-') as stage:
    decoded=Path(stage)/'preview.wav'
    try:process=subprocess.run([str(decoder.resolve()),'-i','-s',str(result['sample']),'-o','preview.wav',str(bank.resolve())],cwd=stage,capture_output=True,text=True,encoding='utf-8',errors='replace',timeout=90,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
    except subprocess.TimeoutExpired:raise ValueError('波形解码超时：'+str(bank)) from None
    if process.returncode or not decoded.is_file():raise ValueError('波形解码失败：'+(process.stderr or process.stdout)[-1200:])
    shutil.copyfile(decoded,tmp)
   os.replace(tmp,out)
  finally:tmp.unlink(missing_ok=True)
 return {**result,'path':str(out),'bank':str(bank),'fev':str(result['fev']),'notice':f'波形试听 {result["variant"]}/{result["variants"]} · {result["event"]}；未模拟完整 FMOD 混音、空间衰减与参数变化'}
