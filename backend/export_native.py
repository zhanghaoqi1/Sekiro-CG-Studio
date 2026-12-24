from pathlib import Path
import json,math,re,shutil,hashlib
import numpy as np
from assets import protect_output,run_native,sha
from worker import qmul

def opacity_rows(b,length):
 cfg=b.get('modelOpacity')
 if cfg is None:return None
 if not isinstance(cfg,dict):raise ValueError('透明度格式错误')
 a,z,start,end=(cfg.get(k) for k in ('from','to','start','end'))
 if any(type(i)!=int for i in [a,z,start,end]) or not(0<=a<=100 and 0<=z<=100 and 0<=start<end):raise ValueError('请检查透明度和起止帧')
 a,z=(int(i*2.55+0.500001) for i in (a,z))
 if a==z or start>=length:return [[0,length+1,a,a]]
 rows=[]
 if start:rows.append([0,start,a,a])
 stop=min(length,end)
 last=int(a+(z-a)*(stop-start)/(end-start)+0.5)
 rows.append([start,stop-start,a,last])
 rows.append([stop,length+1-stop,last,last])
 return rows

def native_name(cg_id):
 if not isinstance(cg_id,int) or cg_id<0 or cg_id>99999999:raise ValueError('CG ID 必须是有效的八位以内整数')
 return f's{cg_id//1000000:02d}_{cg_id//10000%100:02d}_{cg_id%10000:04d}'
def validate_native_source(project):
 from native_source import resolve_native_source
 if project.get('native'):resolve_native_source(project)
 return True
def scene_signature(p):
 d={k:p[k] for k in ('fps','cgId','map','anchor')};d['actors']=[dict(id=a['id'],resourceName=a['resourceName']) for a in p['actors']];d['cuts']=[{k:c[k] for k in ('id','name','duration','actors','camera','events')} for c in p['cuts']]
 used={clip['assetId'] for cut in p['cuts'] for binding in cut['actors'].values() for clip in [binding,*binding.get('clips',[])]};d['assets']={}
 for key in used:
  a=p['assets'][key];animation=a.get('animation') or {};content=animation.get('dataHash')
  if not content and animation.get('dataPath'):content=sha(animation['dataPath'])
  d['assets'][key]=dict(skeleton=a.get('skeleton'),sampleRig=a.get('sampleRig'),animation=dict(fps=animation.get('fps'),frames=animation.get('frames'),dataHash=content))
 # Native DOF-only edits can patch MQB/GPARAM without rebuilding opaque HKX tracks.
 for cut,original in zip(d['cuts'],p['cuts']):
  transition=original.get('transition') or {}
  if transition.get('mode','inherit')!='inherit':cut['transition']=transition
  def camera_signature(camera):
   camera={k:v for k,v in camera.items() if k!='nativeDof'}
   if 'clips' in camera:camera['clips']=[dict(clip,camera=camera_signature(clip.get('camera',{}))) for clip in camera['clips']]
   return camera
  cut['camera']=camera_signature(cut['camera'])
  cut['events']=[dict(e) for e in cut['events']]
  for event in cut['events']:
   event.pop('trackId',None)
   event.pop('audioDependency',None)
   if event.get('native'):
    event['native']=dict(event['native']);event['native'].pop('template',None);event['native'].pop('detached',None)
 return d
def playback_window(project):
 # Keep editable spans intact, even for a partially played last crossfade.
 # Only event dispositions have a native duration to cap. Animation samples
 # have already been evaluated in their original time domains by bake.mjs.
 result=dict(project,cuts=[])
 for cut in project['cuts']:
  duration=cut['duration']
  events=[dict(e,duration=min(e['duration'],duration-e['start'])) for e in cut['events'] if 0<=e['start']<duration]
  camera=dict(cut['camera'])
  for key in ('clips','focusClips'):
   if key in camera:camera[key]=[x for x in camera[key] if x['start']<duration]
  result['cuts'].append(dict(cut,events=events,camera=camera))
 return result

def export_project(q,c):
 from hkx_scene import write_scene
 from transitions import transition_rows
 from native_source import resolve_native_source,freeze_native_source
 from config import ROOT
 from gparam_transfer import canonicalize_gparam,materialize_fresh_look
 project=materialize_fresh_look(canonicalize_gparam(playback_window(q['project']),c),c);source=c['templateBundle']
 if project.get('native'):
  verified=resolve_native_source(project);source=freeze_native_source(verified,ROOT/'cache/native-sources',project['native'].get('sourceHash'))['source']
 baked=json.loads(Path(q['baked']).read_text('utf-8'));output=protect_output(q['output'],[source],c['gameDirectory']);output.mkdir(parents=True,exist_ok=False)
 from audio_transfer import prepare_project_audio
 project,audio_transfer=prepare_project_audio(project,c,Path(q.get('cache') or ROOT/'cache'),output)
 name=native_name(project['cgId']);scene_dir=output/'native';scene_dir.mkdir();rows=[];source_native=project.get('native') or {};unchanged=False
 if source_native.get('baseline'):
  old=json.loads(source_native['baseline']);unchanged=scene_signature(old)==scene_signature(project)
 if unchanged:
  target=output/'cutscene'/(name+'.cutscenebnd.dcx');target.parent.mkdir(parents=True);shutil.copyfile(source,target)
  run_native(c,'bundleRead',source=str(target),cache=str(output/'readback'))
  me=next(f for f in source_native['metadata']['files'] if f['name'].lower().endswith('.mqb'));shutil.copyfile(me['path'],output/(name+'.mqb'))
  result=dict(passed=True,unchangedPassthrough=True,files=[str(target),str(output/(name+'.mqb'))],gameTested=False)
 else:
  if source_native.get('unsupportedRebuild'):raise ValueError('该原生场景暂不支持编辑后重建：'+'；'.join(source_native['unsupportedRebuild']))
  inherited_source_index=0
  for cut_number,cut in enumerate(baked['cuts']):
   cut['name']=f'cut{(cut_number+1)*10:04d}'
   definition=next(v for v in project['cuts'] if v['id']==cut['id']);anchor=definition.get('nativeAnchor',project['anchor']);actors=[]
   for row in cut['actors']:
    sk=row['skeleton'];samples=np.fromfile(row['path'],dtype='<f4').reshape(cut['duration']+1,len(sk['names']),10).copy();name_actor=row['name']
    # Native cutscene namespaces are instances, while logical source bone names remain untouched in the project.
    names=[]
    for bone in sk['names']:
     # Strip only the scene instance prefix. Names such as c5060_Chainmail_Bone_Cloth_L_01 are literal rig names.
     clean=re.sub(r'^c\d{4}_\d{4}(?:_|$)','',bone,flags=re.I) if not re.fullmatch(r'c\d{4}',bone,re.I) else ''
     names.append(name_actor+('_'+clean if clean else ''))
    if name_actor.startswith('d'):names=sk['names']
    sk=dict(sk,names=names)
    if name_actor.startswith('d') and len(sk['names'])==1 and not definition['actors'][row['actorId']].get('useAuthoredFxPosition', False):
     samples[:,0,:3]=np.asarray(cut['focus'])
    for b,parent in enumerate(sk['parents']):
     if parent==-1:samples[:,b,:3]-=anchor
    actors.append(dict(name=name_actor,skeleton=sk,samples=samples))
   camera=np.asarray(cut['camera'],dtype='<f4').reshape(cut['duration']+1,1,10);camera[:,0,:3]-=anchor
   corr=[0,-math.sqrt(.5),-math.sqrt(.5),0]
   for v in camera[:,0]:v[3:7]=qmul(v[3:7],corr)
   path=scene_dir/(cut['name']+'.hkx');decoded=write_scene(c['schemaTemplate'],path,actors,dict(samples=camera,fov=np.radians(cut['fov'])),cut['duration']+1,project['fps'])
   expected={a['name']:a['samples'] for a in actors};expected['cam0010']=camera
   for d in decoded:
    if not np.array_equal(d['samples'],expected[d['name']].astype('<f4')):raise ValueError('HKX 回读采样不一致：'+d['name'])
   if definition.get('nativeCutIndex') is not None:inherited_source_index=definition['nativeCutIndex']
   rows.append(dict(name=cut['name'],id=cut['id'],duration=cut['duration'],nativeCutIndex=definition.get('nativeCutIndex',inherited_source_index),freshCut=definition.get('nativeCutIndex') is None,anchor=anchor,hkx=str(path),focus=[[float(v[i]-anchor[i]) for i in range(3)] for v in cut['focus']],actors=[dict(id=r['actorId'],name=r['name'],alphaRows=opacity_rows(definition['actors'][r['actorId']],cut['duration']),modelMasks=definition['actors'][r['actorId']].get('modelMasks',next(a for a in project['actors'] if a['id']==r['actorId']).get('modelMasks'))) for r in cut['actors']],events=definition['events'],fadeSegments=transition_rows(definition.get('transition'),cut['duration'])))
  result=run_native(c,'bundleWrite',source=source,output=str(output),name=name,fps=project['fps'],cuts=rows,eventTemplate=c['eventTemplate'],fadeTemplate=str(Path(c['gameDirectory'])/'cutscene/s10_00_0000.cutscenebnd.dcx'),importedSource=bool(project.get('native')))
  result['hkxExactReadback']=True;result['gameTested']=False
 from native_dof import export_dof
 dof=export_dof(project,output,c)
 if dof:
  result['nativeDof']=dof;result['files'].append(dof['gparam'])
 from native_gparam import export_gparam
 common=export_gparam(project,output,c)
 if common:
  result['nativeGparam']=common
  if common['gparam'] not in result['files']:result['files'].append(common['gparam'])
 from captions import export_captions
 captions=export_captions(project,output,c,name)
 if captions:
  result['captions']=captions
  result['files'].extend(captions['files'])
 # Startup and battle handoff are intentionally a configurable, readable snippet, not a rewrite of a map's event file.
 snippet=output/'启动事件_配置模板.js';snippet.write_text('// CG ID: '+str(project['cgId'])+'\n// 地图: '+project['map']+'\n// 配置触发区域、完成旗标和接战区域后合入地图事件。\n// 连续音乐请在播放开始/结束/跳过处启停，避免分镜重播。\nPlayCutsceneToPlayer('+str(project['cgId'])+', CutscenePlayMode.Skippable, 10000);\nWaitForOngoingCutsceneFinished();\n',encoding='utf-8')
 from audio_requirements import project_audio_warnings
 from audio_resolver import sound_roots
 audio_config={**c,'soundDirectories':[str(output/'sound'),*[str(p) for p in sound_roots(c)]]}
 result['warnings']=project_audio_warnings(project,audio_config,Path(q.get('cache') or output/'dependency-cache'))
 result['audioTransfer']=audio_transfer
 result['files'].extend(audio_transfer['files'])
 result['eventTemplate']=str(snippet);result['output']=str(output);(output/'validation.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf-8');return result
