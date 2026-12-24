"""One request per process; stdout is a single JSON result, diagnostics go to stderr."""
from pathlib import Path,PureWindowsPath
import sys,json,contextlib,traceback,uuid,math,shutil
from config import configure,ROOT

def vec(v,default=None):
 if v is None:return default or [0,0,0]
 if isinstance(v,list):return v
 return [float(v[k]) for k in ('X','Y','Z')]
def qmul(a,b):
 x,y,z,w=a;X,Y,Z,W=b;return list(map(float,[w*X+x*W+y*Z-z*Y,w*Y-x*Z+y*W+z*X,w*Z+x*Y-y*X+z*W,w*W-x*X-y*Y-z*Z]))
def uid():return str(uuid.uuid4())
def bundle_project(source,cache,c):
 from assets import run_native,sha,save_asset
 from hkx_scene import read_scene
 from native_source import freeze_native_source
 import numpy as np,re
 original_source=str(Path(source).resolve());snapshot=freeze_native_source(source,cache/'source');source=snapshot['source']
 meta=run_native(c,'bundleRead',source=source,cache=str(cache/'native'));native=json.loads(Path(meta['mqb']).read_text('utf-8-sig'))
 p=dict(schemaVersion=1,id=uid(),name=meta['name'],fps=meta['fps'],cgId=int(re.sub(r'\D','',meta['name'])) if re.fullmatch(r's\d{2}_\d{2}_\d{4}',meta['name']) else 11039999,map='m'+meta['name'][1:6],anchor=[0,0,0],assets={},actors=[],cuts=[],native=dict(**snapshot,metadata=meta,baseline=None),warnings=[])
 roles={};hkx=[f for f in meta['files'] if f['name'].lower().endswith('.hkx')]
 mqb_file=next(f['path'] for f in meta['files'] if f['name'].lower().endswith('.mqb'));mqb_hash=sha(mqb_file)
 for ci,cut in enumerate(meta['cuts']):
  scene_files=[f for f in hkx if re.search(r'[\\/]'+re.escape(cut['name'])+r'[\\/]',f['name'])]
  if not scene_files:raise ValueError('分镜缺少 HKX：'+cut['name'])
  f=scene_files[0]
  native_cut=native['Cuts'][ci];anchor=[0,0,0]
  try:anchor=vec(next(d for tl in native_cut['Timelines'] for d in tl['Dispositions'] if native['Resources'][d['ResourceIndex']]['Unk48']==265)['Transforms'][0]['Translation'])
  except (KeyError,IndexError,StopIteration):pass
  if ci==0:p['anchor']=anchor
  row=dict(id=uid(),name=cut['name'],duration=int(cut['duration']),actors={},events=[],nativeCutIndex=ci,nativeHkx=f['path'],nativeAnchor=anchor)
  tracks=[];seen={}
  active_indices={d['ResourceIndex'] for tl in native_cut['Timelines'] for d in tl['Dispositions']}
  active_cameras={native['Resources'][i]['Name'] for i in active_indices if native['Resources'][i]['Unk48']==3}
  def driver_for(name):
   result=set()
   for index in active_indices:
    resource=native['Resources'][index]
    if resource['Name']!=name:continue
    visited=set()
    while index>=0 and index not in visited:
     visited.add(index);resource=native['Resources'][index]
     if resource.get('Path') and str(resource['Path']).lower().endswith(('.hkt','.hkx')):result.add(PureWindowsPath(resource['Path']).stem.lower())
     index=resource['ParentIndex']
   return result
  for scene_file in scene_files:
   for track in read_scene(scene_file['path'],allow_opaque=True):
    drivers=driver_for(track['name'])
    if drivers and PureWindowsPath(scene_file['name']).stem.lower() not in drivers:continue
    if track['name'] in seen:
     old=seen[track['name']]
     if not np.array_equal(old['samples'],track['samples']):
      message=cut['name']+' 的同名轨道 '+track['name']+' 有多个动画源，预览保留首个匹配的活动绑定；禁止编辑后重建'
      p['warnings'].append(message);p['native'].setdefault('unsupportedRebuild',[]).append(message)
     continue
    seen[track['name']]=track;tracks.append(track)
  if len(scene_files)>1:
   message=cut['name']+' 包含多个 HKX，可导入预览及原包无损导出；编辑后重建暂未支持'
   p['warnings'].append(message);p['native'].setdefault('unsupportedRebuild',[]).append(message)
  if any(t.get('compressed') for t in tracks):
   message=cut['name']+' 的压缩场景轨道已解码供预览，暂仅允许原包无损导出'
   p['warnings'].append(message);p['native'].setdefault('unsupportedRebuild',[]).append(message)
  for track in tracks:
   name=track['name'];sk=track['skeleton']
   if track.get('opaque'):
    message=cut['name']+'：'+track['diagnostic']+'；原始数据已保留，未以参考姿态替代动作'
    p['warnings'].append(message);p['native'].setdefault('unsupportedRebuild',[]).append(message)
    if name.startswith('cam'):continue
    a=dict(id=uid(),label=name+' [未解码：'+track['animationType']+']',character=name.split('_')[0],skeleton=sk,animation=dict(fps=30,frames=max(1,int(track['duration']*30)+1)),meshes=[],source=str(Path(source).resolve()),nativeSkeletonName=name,previewUnavailable=True,animationType=track['animationType'])
    p['assets'][a['id']]=a
    if name not in roles:
     actor=dict(id=uid(),assetId=a['id'],resourceName=name,label=name,helper=not bool(re.match(r'^c\d{4}',name)));roles[name]=actor;p['actors'].append(actor)
    row['actors'][roles[name]['id']]=dict(assetId=a['id'],start=0,end=row['duration'],sourceStart=0,speed=1,loop=False,offset=[0,0,0],rotation=[0,0,0,1],visible=False,keys={})
    continue
   data=track['samples'].copy()
   for bi,parent in enumerate(sk['parents']):
    if parent==-1:data[:,bi,:3]+=anchor
   if name.startswith('cam') and data.shape[1]==1 and (not active_cameras or name in active_cameras):
    keys=dict(position=[],rotation=[],fovH=[]);corr=[0,math.sqrt(.5),math.sqrt(.5),0]
    for fr,v in enumerate(data[:,0]):
     keys['position'].append(dict(frame=fr,value=v[:3].tolist()));keys['rotation'].append(dict(frame=fr,value=qmul(v[3:7],corr)))
     if track['floats'].shape[1]:keys['fovH'].append(dict(frame=fr,value=float(math.degrees(track['floats'][fr,0]))))
    row['camera']=dict(position=keys['position'][0]['value'],rotation=keys['rotation'][0]['value'],fovH=keys['fovH'][0]['value'] if keys['fovH'] else 55,focus=[0,1,0],blur=0,keys=keys,focusTarget=None,nativeName=name)
   else:
    a=dict(id=uid(),label=name+' / '+cut['name'],character=name.split('_')[0],skeleton=sk,animation=dict(fps=track['fps'],frames=len(data)),meshes=[],source=str(Path(source).resolve()),nativeSkeletonName=name)
    save_asset(a,data,cache/'poses');p['assets'][a['id']]=a
    if name not in roles:
     actor=dict(id=uid(),assetId=a['id'],resourceName=name,label=name,helper=not bool(re.match(r'^c\d{4}',name)));roles[name]=actor;p['actors'].append(actor)
    row['actors'][roles[name]['id']]=dict(assetId=a['id'],start=0,end=row['duration'],sourceStart=0,speed=1,loop=False,offset=[0,0,0],rotation=[0,0,0,1],visible=True,keys={})
  if 'camera' not in row:
   if any(t.get('opaque') and t['name'].startswith('cam') for t in tracks):
    row['camera']=dict(position=[0,1.6,-4],rotation=[0,1,0,0],fovH=55,focus=[0,1,0],blur=0,keys={},focusTarget=None,previewUnavailable=True)
   else:raise ValueError('分镜没有可识别的相机骨架：'+cut['name'])
  # Recognized native cues are viewable and editable; the original objects are retained for unknown data.
  for ti,tl in enumerate(native_cut['Timelines']):
   for di,dis in enumerate(tl['Dispositions']):
    vals={v['Name']:v['Value'] for v in dis.get('CustomData',[])}
    if 'seId' in vals or any(k in vals for k in ('sfxId','sfxID','effectId','fxId')):
     kind='sound' if 'seId' in vals else 'fx';owner=None;parent=dis.get('Unk28',-1)
     if 0<=parent<len(native_cut['Timelines']):
      pd=native_cut['Timelines'][parent]['Dispositions']
      if pd:
       rn=native['Resources'][pd[0]['ResourceIndex']]['Name'];owner=roles.get(rn,{}).get('id')
     row['events'].append(dict(id=uid(),kind=kind,label=kind,owner=owner,start=dis['StartFrame'],duration=dis['Duration'],soundType=int(vals.get('seType',1)),resourceId=int(vals.get('seId',next((vals[k] for k in ('sfxId','sfxID','effectId','fxId') if k in vals),0))),dummy=int(vals.get('dmypolyId',-1)),slot=int(vals.get('slotNo',-1)),native=dict(timeline=ti,disposition=di,fields=vals,template=dict(dataPath=mqb_file,dataHash=mqb_hash,cutIndex=ci,timeline=ti,disposition=di))))
  for tl in native_cut['Timelines']:
   masks={f['Name']:f['Value'] for f in tl.get('CustomData',[]) if f['Name'].startswith('dispMask')}
   if not masks:continue
   for dis in tl['Dispositions']:
    name=native['Resources'][dis['ResourceIndex']]['Name'];actor_id=roles.get(name,{}).get('id')
    if actor_id in row['actors']:row['actors'][actor_id]['nativeModelMasks']=[bool(masks.get('dispMask'+str(i),1)) for i in range(32)]
  for tl in native_cut['Timelines']:
   for dis in tl['Dispositions']:
    if native['Resources'][dis['ResourceIndex']].get('Unk48')!=167:continue
    idx=dis.get('Unk28',-1)
    if not 0<=idx<len(native_cut['Timelines']):continue
    for parent in native_cut['Timelines'][idx]['Dispositions']:
     aid=roles.get(native['Resources'][parent['ResourceIndex']]['Name'],{}).get('id')
     fields={k['Name']:k['Value'] for k in dis['CustomData']}
     if aid in row['actors'] and {'beginAlpha','endAlpha'}<=fields.keys():
      row['actors'][aid].setdefault('nativeOpacity',[]).append([dis['StartFrame'],dis['Duration'],fields['beginAlpha'],fields['endAlpha']])
  # Resolve native DOF point tracks (including parented helper skeletons).
  dof=next((dis for tl in native_cut['Timelines'] for dis in tl['Dispositions'] if native['Resources'][dis['ResourceIndex']].get('Unk48')==245),None)
  if dof:
   transforms=dof.get('Transforms',[]);focus=[]
   parent=dof.get('Unk28',-1);helper=None
   if 0<=parent<len(native_cut['Timelines']):
    parent_dis=native_cut['Timelines'][parent]['Dispositions']
    if parent_dis:
     rn=native['Resources'][parent_dis[0]['ResourceIndex']]['Name'];helper=next((t for t in tracks if t['name']==rn),None)
   if helper is not None and helper['samples'] is not None:
    for fr,sample in enumerate(helper['samples'][:,0]):focus.append(dict(frame=fr,value=(sample[:3]+anchor).tolist()))
   else:
    focus=[dict(frame=v['Frame'],value=[x+y for x,y in zip(vec(v.get('Translation')),anchor)]) for v in transforms]
   if focus:row['camera']['keys']['focus']=focus;row['camera']['focus']=focus[0]['value']
  from transitions import read_transitions
  row['transition']=read_transitions(native,ci)
  p['cuts'].append(row)
 from native_dof import auto_import
 auto_import(p,c,source)
 from native_gparam import auto_import as import_environment
 import_environment(p,c)
 p['native']['baseline']=json.dumps(p,ensure_ascii=False,separators=(',',':'))
 return p

def handle(q,c):
 from assets import list_animations,decode_animation,extract_models,sha,run_native
 command=q['command'];cache=Path(q.get('cache') or ROOT/'cache');cache.mkdir(parents=True,exist_ok=True)
 if command=='loadNativeTransitions':
  from transitions import read_transitions
  project=q['project'];m=json.loads(Path(project['native']['metadata']['mqb']).read_text('utf-8-sig'))
  return [read_transitions(m,cut.get('nativeCutIndex',0)) if cut.get('nativeCutIndex') is not None else dict(mode='cut') for cut in project['cuts']]
 if command=='loadNativeGparam':
  from native_gparam import load_native_gparam
  return load_native_gparam(q['project'],c,q.get('path'))
 if command=='loadNativeDof':
  from native_dof import load_native_dof
  return load_native_dof(q['project'],c,q.get('path'))
 if command=='scanCGMotions':
  from cg_motion import scan_cg_motions
  return scan_cg_motions(q['path'],c)
 if command=='extractCGMotion':
  from cg_motion import extract_cg_motion
  return extract_cg_motion(q['token'],q['clipId'],q['start'],q['end'],q.get('targetSkeleton'))
 if command=='capabilities':return dict(settings=c,ready={k:Path(c[k]).exists() for k in ('gameDirectory','pythonDeps','decoder','soulsDll','schemaTemplate')})
 if command=='inspect':
  path=Path(q['path'])
  if not path.is_file():raise ValueError('文件不存在：'+str(path))
  if '.anibnd' in path.name.lower():return dict(clips=list_animations(path))
  raise ValueError('请选择角色 .anibnd.dcx 动画库')
 if command=='importBundle':return bundle_project(q['path'],cache/sha(q['path'])[:16],c)
 if command=='importScene':
  from hkx_scene import read_scene
  import math
  rows=read_scene(q['path']);camera=next((r for r in rows if r['name'].startswith('cam') and r['samples'].shape[1]==1),None)
  if camera is None:raise ValueError('此 HKX 没有场景相机；普通角色动作请使用“添加角色”并提供对应骨架')
  fps=round(camera['fps']) if abs(camera['fps']-round(camera['fps']))<.001 else camera['fps'];duration=len(camera['samples'])-1;cut=dict(id=uid(),name='cut0010',duration=duration,actors={},events=[])
  p=dict(schemaVersion=1,id=uid(),name=Path(q['path']).stem,fps=fps,cgId=11039999,map='m11_03',anchor=[0,0,0],assets={},actors=[],cuts=[cut])
  for r in rows:
   if r is camera:continue
   a=dict(id=uid(),label=r['name'],character=r['name'].split('_')[0],skeleton=r['skeleton'],animation=dict(fps=r['fps'],frames=len(r['samples'])),meshes=[],source=str(Path(q['path']).resolve()));save_asset(a,r['samples'],cache/'scenes');p['assets'][a['id']]=a;actor=dict(id=uid(),assetId=a['id'],resourceName=r['name'],label=r['name'],helper=r['name'].startswith('d'));p['actors'].append(actor);cut['actors'][actor['id']]=dict(assetId=a['id'],start=0,end=duration,sourceStart=0,speed=1,loop=False,offset=[0,0,0],rotation=[0,0,0,1],visible=True,keys={})
  keys=dict(position=[],rotation=[],fovH=[]);corr=[0,math.sqrt(.5),math.sqrt(.5),0]
  for f,v in enumerate(camera['samples'][:,0]):keys['position'].append(dict(frame=f,value=v[:3].tolist()));keys['rotation'].append(dict(frame=f,value=qmul(v[3:7],corr)));keys['fovH'].append(dict(frame=f,value=float(math.degrees(camera['floats'][f,0])) if camera['floats'].shape[1] else 55))
  cut['camera']=dict(position=keys['position'][0]['value'],rotation=keys['rotation'][0]['value'],fovH=keys['fovH'][0]['value'],focus=[0,1,0],blur=0,focusTarget=None,keys=keys);return p
 if command in ('importActor','importAnimation'):
  folder=cache/uid();a=decode_animation(q['path'],q['member'],folder,c,q.get('skeleton'))
  if q.get('models'):a['meshes']=extract_models(q['models'],folder/'models',c)
  return a
 if command=='importModels':return extract_models(q['paths'],cache/'models',c)
 if command=='importGameMap':
  from game_map import import_game_map
  return import_game_map(q['path'],cache/'maps',c,center=q.get('center'),radius=q.get('radius'),preview_cell=q.get('preview_cell',.2),coordinate_space=q.get('coordinate_space','map-local'))
 if command=='importGround':
  import numpy as np
  file=Path(q['path'])
  if file.suffix.lower()=='.obj':return dict(format='obj',path=str(file.resolve()))
  if file.suffix.lower()!='.npz':raise ValueError('地面支持 OBJ 或包含 vertices/faces 的 NPZ')
  with np.load(file,allow_pickle=False) as doc:
   v=np.asarray(doc['vertices'],dtype='<f4');f=np.asarray(doc['faces'],dtype='<u4').reshape(-1,3)
  if v.ndim!=2 or v.shape[1]!=3 or not np.isfinite(v).all():raise ValueError('地面顶点必须是有限 XYZ 坐标')
  if f.size and int(f.max())>=len(v):raise ValueError('地面三角面索引越界')
  used,remap=np.unique(f,return_inverse=True);v=v[used];f=remap.reshape(-1,3).astype('<u4');target=cache/(uid()+'.ground.bin');target.write_bytes(v.tobytes()+f.tobytes());return dict(format='mesh',dataPath=str(target),vertices=len(v),indices=f.size,source=str(file.resolve()),offset=[0,0,0])
 if command=='snapshotAudio':
  from audio_transfer import snapshot_audio
  return snapshot_audio(q['payload'],c,cache)
 if command=='inspectAudio':
  from audio_requirements import inspect_audio
  return inspect_audio(q,c,cache)
 if command=='previewAudio':
  from audio import preview_audio
  return preview_audio(q,c,cache)
 if command=='exportGparam':
  from gparam_only import export_only
  return export_only(q,c)
 if command=='export':
  from export_native import export_project
  return export_project(q,c)
 if command=='saveSettings':
  (ROOT/'settings.json').write_text(json.dumps(q['settings'],ensure_ascii=False,indent=2),encoding='utf-8');return True
 raise ValueError('未知命令：'+str(command))
def main():
 q={}
 try:
  q=json.loads(Path(sys.argv[1]).read_text('utf-8-sig'))
  with contextlib.redirect_stdout(sys.stderr):c=configure(q.get('settings'));result=handle(q,c)
  response=dict(ok=True,result=result)
 except Exception as exc:
  details=traceback.format_exc();print(details,file=sys.stderr)
  folder=ROOT/'work/diagnostics';folder.mkdir(parents=True,exist_ok=True);log=folder/(uid()+'.txt');log.write_text(details,encoding='utf-8')
  response=dict(ok=False,error=f'{type(exc).__name__}: {exc}\n输入文件：{q.get("path",q.get("command","未知"))}\n诊断日志：{log}')
 sys.stdout.write(json.dumps(response,ensure_ascii=True,allow_nan=False));return 0 if response['ok'] else 1
if __name__=='__main__':raise SystemExit(main())
