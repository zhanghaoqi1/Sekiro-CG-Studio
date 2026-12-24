"""Typed, portable native Lens Simulation profiles. No writes to live game data."""
from pathlib import Path
import base64,hashlib,json,math,subprocess,uuid,copy,struct
BOOLS={'Enable','UseCameraFocus','NearCoCMode Linear','FarCoCMode Linear','HiResolutionBlur','NearFarSeparatedBlur','PreTempAA'}
INTS={'ApertureShape','CoCBlurCountPreMask','CoCBlurCount(1)','CoCBlurCount(2)','CoCMode'}
REQUIRED={'Enable','UseCameraFocus','Lens F','Av (絞り値)','FilmSize(mm)','NearEnd','NearStart','FarStart','FarEnd','FocusDist','LinearCoCFactorNear','LinearCoCFactorFar'}
def validate_profile(v):
 if not REQUIRED<=v.keys():raise ValueError('原生景深缺少必要字段')
 for k,x in v.items():
  if k in BOOLS:
   if type(x) is not bool:raise ValueError(k+' 必须是开关')
  elif type(x) not in (int,float) or not math.isfinite(x) or k in INTS and type(x) is not int:raise ValueError(k+' 数值无效')
  elif k in INTS:
   if not -2147483648<=x<=2147483647:raise ValueError(k+' 超出 Int32 范围')
  elif abs(x)>3.4028234663852886e38:raise ValueError(k+' 超出 Float32 范围')
 for k in ['Lens F','Av (絞り値)','FilmSize(mm)']:
  if v[k]<=0 or struct.unpack('<f',struct.pack('<f',v[k]))[0]<=0:raise ValueError(k+' 必须是可表示的大于零 Float32 数值')
 for k in ['NearEnd','NearStart','FarStart','FarEnd','FocusDist','LinearCoCFactorNear','LinearCoCFactorFar']:
  if v[k]<0:raise ValueError(k+' 不能为负数')
 if v['NearEnd']>v['NearStart'] or v['FarStart']>v['FarEnd']:raise ValueError('景深边界顺序错误')
 return True
def verify_snapshot(s):
 try:b=base64.b64decode(s['bytesBase64'],validate=True)
 except Exception as e:raise ValueError('原生景深源快照无效') from e
 if hashlib.sha256(b).hexdigest()!=s.get('sha256'):raise ValueError('原生景深源快照哈希不一致')
 return b
def validate_references(refs,available):
 for r in refs:
  if r['bank']==0 and r['id']>=0 and r['id'] not in available:raise ValueError('所选 GPARAM 缺少原 CG 引用的景深编号 '+str(r['id'])+'；请使用匹配的配置文件')
 return True
def allocate_profile_ids(used,count):
 used=set(used);result=[];i=1000
 while len(result)<count:
  if i not in used:result.append(i)
  i+=1
 return result
def run_adapter(c,action,**args):
 from config import ROOT
 folder=ROOT/'work/native-dof/requests';folder.mkdir(parents=True,exist_ok=True);req=folder/(uuid.uuid4().hex+'.json');res=req.with_suffix('.result.json')
 req.write_text(json.dumps(dict(c,action=action,result=str(res),**args),ensure_ascii=False),encoding='utf8')
 p=subprocess.run([c['powershell'],'-NoProfile','-File',str(Path(__file__).with_name('dof_native.ps1')),'-Request',str(req)],capture_output=True,text=True,encoding='utf8',errors='replace',creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
 if p.returncode:raise ValueError((p.stderr or p.stdout)[-5000:])
 return json.loads(res.read_text('utf-8-sig'))
def inspect_gparam(path,c):
 b=Path(path).read_bytes();r=run_adapter(c,'read',source=str(Path(path).resolve()));r['source']=dict(name=Path(path).name,bytesBase64=base64.b64encode(b).decode(),sha256=hashlib.sha256(b).hexdigest());r['schemaVersion']=1;return r

def load_native_dof(project,c,path=None):
 from assets import run_native
 from config import ROOT
 native=project.get('native') or {};meta=native.get('metadata') or {};mqb=meta.get('mqb')
 if not mqb or not Path(mqb).is_file():
  source=native.get('source') or c['templateBundle'];meta=run_native(c,'bundleRead',source=source,cache=str(ROOT/'work/native-dof/source'/uuid.uuid4().hex));mqb=meta['mqb']
 m=json.loads(Path(mqb).read_text('utf-8-sig'));name=m['Name'];original=Path(native.get('originalSource') or native.get('source') or c['templateBundle']);game=Path(c['gameDirectory'])
 candidates=[Path(path)] if path else [original.parent.parent/'param/drawparam'/(name+'.gparam.dcx'),original.parent/(name+'.gparam.dcx'),game/'EFmods/param/drawparam'/(name+'.gparam.dcx'),game/'param/drawparam'/(name+'.gparam.dcx')]
 file=next((f for f in candidates if f.is_file()),None)
 if file is None:raise ValueError('没有找到 '+name+'.gparam.dcx；请使用“从 GPARAM 读取”选择原版 CG 的景深配置文件')
 data=inspect_gparam(file,c);profiles={p['id']:p for p in data['profiles']};cuts=[]
 inherited_index=0
 for index,cut in enumerate(project['cuts']):
  if cut.get('nativeCutIndex') is not None:inherited_index=cut['nativeCutIndex']
  source_index=inherited_index;source_cut=m['Cuts'][min(source_index,len(m['Cuts'])-1)];refs=[]
  for tl in source_cut['Timelines']:
   for d in tl['Dispositions']:
    native_fields={v['Name']:v for v in d.get('CustomData',[]) if v['Name'] in ('beginDofId','endDofId','beginDofBank','endDofBank')}
    fields={v['Name']:v['Value'] for v in d.get('CustomData',[])}
    for kind in ('begin','end'):
     if kind+'DofId' in fields:refs.append(dict(start=d['StartFrame'],end=d['StartFrame']+d['Duration']-1,duration=d['Duration'],bank=fields.get(kind+'DofBank',-1),id=fields[kind+'DofId'],kind=kind,nativeFields=copy.deepcopy(native_fields)))
    animated=any(v.get('Sequences') for v in d.get('CustomData',[]) if v['Name'] in ('beginDofId','endDofId','beginDofBank','endDofBank'))
    if animated and path and project.get('nativeDof',{}).get('source',{}).get('sha256')!=data['source']['sha256']:raise ValueError('此 CG 含景深编号动画序列，暂不支持替换为不同源 GPARAM；请读取匹配的原生配置')
  validate_references(refs,profiles)

  ref=next((r for r in refs if r['start']==0 and r['id'] in profiles and r['bank']==0 and r['kind']=='begin'),None)
  if ref is None:ref=next((r for r in refs if r['id'] in profiles and r['bank']==0 and r['kind']=='begin'),None)
  profile=profiles.get(ref['id']) if ref else data['profiles'][0]
  config=dict(mode='inherit',profileId=profile['id'],values=copy.deepcopy(profile['values']),references=refs)
  active=[r for r in refs if r['kind']=='begin' and r['bank']==0 and r['id'] in profiles]
  unsupported_timing=any(any(f.get('Sequences') for f in r['nativeFields'].values()) or r['kind']=='end' and r['bank']==0 and r['id']>=0 for r in refs)
  if unsupported_timing:
   warning='分镜 '+str(index+1)+' 含原生景深插值或编号动画；引用、区间和序列已保留，预览仅显示起始配置'
   config['previewWarnings']=[warning];data.setdefault('previewWarnings',[]).append(warning)
  elif len(active)>1 and any(r['start']>0 for r in active):
   config['segments']=[dict(start=r['start'],end=min(cut['duration'],r['end']),mode='inherit',profileId=r['id'],values=copy.deepcopy(profiles[r['id']]['values'])) for r in sorted(active,key=lambda r:r['start'])]
  cuts.append(config)
 return dict(data=data,cuts=cuts)
def auto_import(project,c,source):
 try:
  result=load_native_dof(project,c);project['nativeDof']=result['data']
  for cut,d in zip(project['cuts'],result['cuts']):cut['camera']['nativeDof']=d
 except ValueError:pass # Missing optional sidecar must not break legacy CG import.

def destination_lenses(camera):
 # Match the renderer. Legacy clipboard snapshots retain donor references;
 # an intentional look transfer is explicitly marked transplantedFrom.
 clips=camera.get('clips') or []
 if not camera.get('nativeDof'):return clips
 result=[]
 for clip in clips:
  body=clip.get('camera',{});d=body.get('nativeDof') or {}
  if body.get('lookPolicy')=='destination' or (isinstance(d.get('references'),list) and not d.get('transplantedFrom')):
   body=dict(body,nativeDof=camera['nativeDof'])
   clip=dict(clip,camera=body)
  result.append(clip)
 return result

def effective_cut_profile(cut,data=None):
 """Resolve the one GPARAM profile native export can apply to this whole cut.

 Camera preview uses the last active overlay, including its endpoints. Native
 GPARAM is per cut, so only a full-cut overlay can replace the inherited profile;
 any visible partial overlay must agree with that effective profile's values.
 """
 camera=cut['camera'];base=camera.get('nativeDof') or {};clips=destination_lenses(camera)
 if not clips:return base
 duration=cut['duration']
 def values(profile):
  if profile.get('values') is not None:return profile['values']
  return next((p['values'] for p in (data or {}).get('profiles',[]) if p['id']==profile.get('profileId')),None)
 full=next((clip for clip in reversed(clips) if clip['start']<=0 and clip['end']>=duration),None)
 selected=(full.get('camera',{}).get('nativeDof') or {}) if full else base
 expected=values(selected);boundaries={0,duration}
 for clip in clips:
  if clip['end']<0 or clip['start']>duration:continue
  boundaries.update((max(0,clip['start']),min(duration,clip['end'])))
 boundaries=sorted(boundaries);probes=boundaries+[(a+b)/2 for a,b in zip(boundaries,boundaries[1:])]
 for frame in probes:
  active=next((clip for clip in reversed(clips) if clip['start']<=frame<=clip['end']),None)
  profile=(active.get('camera',{}).get('nativeDof') or {}) if active else base
  if values(profile)!=expected:raise ValueError('原生景深目前按分镜生效，镜头词条与本分镜配置不同，请先统一景深设置')
 if expected==values(base):return base
 # An inherited profile copied from another camera still needs an explicit native
 # assignment when its values differ from this destination cut's inherited data.
 if full and expected is not None:
  promoted=copy.deepcopy(selected);promoted['mode']='override';promoted['values']=copy.deepcopy(expected)
  if 'profileId' not in promoted:raise ValueError('请先读取 GPARAM 原生景深源配置')
  return promoted
 raise ValueError('原生景深目前按分镜生效，镜头词条与本分镜配置不同，请先统一景深设置')

def effective_cut_profiles(cut,data=None):
 """Resolve inclusive integer-frame DOF intervals using camera overlay priority.

 Imported segments belong to an inherited camera profile. An explicit base
 override edits the entire base; a pasted overlay has priority at its endpoints.
 """
 camera=cut['camera'];base=camera.get('nativeDof') or {};clips=destination_lenses(camera);duration=cut['duration']
 boundaries={0,duration+1}
 def add_bounds(start,end):
  if not all(type(v) in (int,float) and math.isfinite(v) for v in (start,end)):raise ValueError('镜头景深区间必须是有限帧数')
  start=max(0,math.ceil(start));end=min(duration,math.floor(end))
  if start<=end:boundaries.update((start,end+1))
 def add_segments(profile,start=0,end=duration):
  if profile.get('mode')!='override':
   for segment in profile.get('segments',[]):add_bounds(max(start,segment['start']),min(end,segment['end']))
 add_segments(base)
 for clip in clips:
  add_bounds(clip['start'],clip['end']);add_segments(clip.get('camera',{}).get('nativeDof') or base,clip['start'],clip['end'])
 def resolve(profile,frame):
  if profile.get('mode')!='override':profile=next((s for s in reversed(profile.get('segments',[])) if s['start']<=frame<=s['end']),profile)
  result=copy.deepcopy(profile);result.pop('segments',None)
  if result.get('values') is None:
   values=next((p['values'] for p in (data or {}).get('profiles',[]) if p['id']==result.get('profileId')),None)
   if values is not None:result['values']=copy.deepcopy(values)
  return result
 result=[];ordered=sorted(boundaries)
 for start,end in zip(ordered,ordered[1:]):
  active=next((clip for clip in reversed(clips) if clip['start']<=start<=clip['end']),None)
  selected=(active.get('camera',{}).get('nativeDof') or base) if active else base;profile=resolve(selected,start)
  if result and result[-1]['profile'].get('values')==profile.get('values'):result[-1]['end']=end-1
  else:result.append(dict(start=start,end=end-1,profile=profile))
 if len(result)==1:
  # Preserve the existing no-overlay and full-cut export request exactly.
  chosen=result[0]['profile'];base_profile=resolve(base,0)
  if chosen.get('values')==base_profile.get('values'):chosen=base_profile
  elif chosen.get('values') is not None:chosen['mode']='override'
  result[0]['profile']=chosen
 return result

def export_dof(project,output,c,*,standalone=False):
 from export_native import native_name
 data=project.get('nativeDof');overrides=[]
 for index,cut in enumerate(project['cuts']):
  segments=effective_cut_profiles(cut,data)
  base=cut['camera'].get('nativeDof') or {}
  if base.get('mode')=='inherit' and base.get('segments') and not cut['camera'].get('clips'):
   rows={p['id']:p['values'] for p in (data or {}).get('profiles',[])}
   refs=base.get('references',[])
   if all(s['profile'].get('values')==rows.get(s['profile'].get('profileId')) and any(r['kind']=='begin' and r['bank']==0 and r['id']==s['profile'].get('profileId') and r['start']==s['start'] and r.get('end')==s['end'] for r in refs) for s in segments):continue
  if len(segments)>1:
   # Every interval needs an explicit assignment because old DOF references are
   # neutralized for this cut, including restoration of its inherited base.
   for segment in segments:
    d=segment['profile'];validate_profile(d.get('values',{}))
    if 'profileId' not in d:raise ValueError('请先读取 GPARAM 原生景深源配置')
    overrides.append(dict(index=index,start=segment['start'],end=segment['end'],profileId=d['profileId'],values=d['values']))
  else:
   d=segments[0]['profile']
   if d.get('mode')=='override':validate_profile(d.get('values',{}));overrides.append(dict(index=index,profileId=d['profileId'],values=d['values']))
 if not data:
  if overrides:raise ValueError('请先读取 GPARAM 原生景深源配置')
  return None
 verify_snapshot(data['source']);output=Path(output);name=native_name(project['cgId']);target=output/'param/drawparam'/(name+'.gparam.dcx');target.parent.mkdir(parents=True,exist_ok=True)
 return run_adapter(c,'export',standalone=standalone,snapshot=data['source'],profiles=overrides,output=str(output),name=name,templateBundle=c['templateBundle'])
