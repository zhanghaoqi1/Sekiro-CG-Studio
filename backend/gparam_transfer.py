"""Rebase pasted Lens Simulation values onto the destination environment snapshot.

Lens rebasing preserves donor values for explicit look transfers. Fresh-cut look
materialization writes destination inheritance as concrete native assignments.
Focus tracks and caller-owned project data remain untouched.
"""
import copy
import tempfile
from pathlib import Path


def canonicalize_gparam(project, config):
 from native_dof import verify_snapshot, run_adapter, validate_profile
 from native_gparam import validate_value
 common=project.get('nativeGparam');donor=project.get('nativeDof')
 if not common:return project
 snapshot=common['source'];raw=verify_snapshot(snapshot)
 cameras=[]
 for cut in project.get('cuts',[]):
  camera=cut.get('camera',{});cameras.append(camera)
  cameras.extend(clip.get('camera',{}) for clip in camera.get('clips',[]))
 configs=[camera['nativeDof'] for camera in cameras if camera.get('nativeDof')]
 mismatch=bool(donor and donor['source']['sha256']!=snapshot['sha256'])
 known={p['id'] for p in (donor or {}).get('profiles',[])}
 missing=any(d.get('profileId') not in known for d in configs)
 if not mismatch and donor and not missing:return project
 if not donor and not configs:return project
 if donor:verify_snapshot(donor['source'])
 # Inspect the actual destination bytes, never the donor's cached row IDs/schema.
 with tempfile.TemporaryDirectory(prefix='cg-gparam-transfer-') as folder:
  path=Path(folder)/'destination.gparam.dcx';path.write_bytes(raw)
  data=run_adapter(config,'read',source=str(path))
 fields={f['name']:f['type'] for f in data['fields']}
 if len(fields)!=len(data['fields']):raise ValueError('镜头景深移植失败：目标 Lens Simulation 字段名称不唯一')
 complete=[p for p in data['profiles'] if set(p['values'])==set(fields)]
 if not complete:raise ValueError('镜头景深移植失败：目标 GPARAM 没有完整 Lens Simulation 源编号')
 donor_rows={p['id']:p['values'] for p in (donor or {}).get('profiles',[])}
 def rebase(d):
  values=d.get('values')
  if values is None:values=donor_rows.get(d.get('profileId'))
  if values is None:raise ValueError('镜头景深移植失败：源镜头缺少完整 Lens Simulation 数值')
  absent=set(fields)-set(values);extra=set(values)-set(fields)
  if absent or extra:raise ValueError('镜头景深移植失败：Lens Simulation 字段不兼容；缺少 '+', '.join(sorted(absent))+'；未知 '+', '.join(sorted(extra)))
  for name,value in values.items():
   try:validate_value(fields[name],value)
   except ValueError as error:raise ValueError('镜头景深移植失败：'+name+'：'+str(error)) from error
  validate_profile(values)
  # Even an inherited donor row needs a new explicit assignment in the target.
  for segment in d.get('segments',[]):rebase(segment)
  inherited_segments=d.get('segments') and d.get('mode')!='override'
  d.update(mode='inherit' if inherited_segments else 'override',profileId=complete[0]['id'],values=copy.deepcopy(values))
  if 'references' in d:d['references']=[]
 result=copy.deepcopy(project)
 for cut in result.get('cuts',[]):
  camera=cut.get('camera',{})
  for cam in [camera,*[clip.get('camera',{}) for clip in camera.get('clips',[])]]:
   if cam.get('nativeDof'):rebase(cam['nativeDof'])
 data.update(schemaVersion=1,source=copy.deepcopy(snapshot));result['nativeDof']=data
 return result


def materialize_fresh_look(project, config):
 """Fresh shots have no original MQB selectors: inherited looks need assignments.

 Only compile a copy. A reference ID cannot imply inheritance after its original
 scene-parameter disposition has been removed by fresh-cut construction.
 """
 from native_dof import effective_cut_profiles
 result=copy.deepcopy(project);previous=None
 for cut in result.get('cuts',[]):
  fresh=cut.get('nativeCutIndex') is None
  if fresh:
   groups=cut.setdefault('nativeGparam',{}).setdefault('groups',{})
   previous_groups=(previous or {}).get('nativeGparam',{}).get('groups',{})
   data=result.get('nativeGparam') or {}
   for g in data.get('groups',[]):
    if g['key'] not in groups:
     fallback=previous_groups.get(g['key'])
     if fallback:groups[g['key']]=copy.deepcopy(fallback)
     elif g.get('profiles'):
      row=g['profiles'][0];groups[g['key']]=dict(mode='inherit',profileId=row['id'],values=copy.deepcopy(row['values']))
   for key,g in previous_groups.items():groups.setdefault(key,copy.deepcopy(g))
   for g in groups.values():
    if g.get('mode')=='inherit' and not g.get('seedOnly') and g.get('values') is not None:g.update(mode='override',references=[])
   cam=cut.setdefault('camera',{});d=cam.get('nativeDof')
   if not d and previous:
    d=effective_cut_profiles(previous,result.get('nativeDof'))[-1]['profile']
    if d.get('values'):cam['nativeDof']=copy.deepcopy(d)
   if not cam.get('nativeDof') and result.get('nativeDof',{}).get('profiles'):
    row=result['nativeDof']['profiles'][0];cam['nativeDof']=dict(mode='inherit',profileId=row['id'],values=copy.deepcopy(row['values']))
   d=cam.get('nativeDof') or {}
   if d.get('mode')=='inherit':
    if d.get('segments'):
     # Preserve imported timing while forcing export instead of trusting source refs.
     d['references']=[]
    elif d.get('values') is not None:d.update(mode='override',references=[])
  previous=cut
 return result
