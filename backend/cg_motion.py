"""Read-only CG actor-motion catalog and inclusive pose extraction.

Catalog tokens resolve exclusively inside the editor cache. Scanning never replaces
an open project; bundle_project is used only as an isolated decoding adapter.
"""
from pathlib import Path
import copy,json,math,re,uuid
import numpy as np
from config import ROOT

CACHE_ROOT=ROOT/'cache'/'cg-motion'
MAX_FRAMES=2_000_000
TOLERANCE=1e-4
FLOAT_WARNING='源动画含浮点/表情通道；本次仅导入骨骼动作，当前预览和导出不携带这些通道。'

def _uid():return str(uuid.uuid4())
def _canonical(name):
 # Case and surrounding whitespace are cosmetic; retain namespaces and suffixes.
 return str(name).strip().casefold()

def _skeleton(sk):
 if not isinstance(sk,dict):raise ValueError('缺少骨架数据')
 names=sk.get('names',[]);parents=sk.get('parents',[])
 if not names or len(names)>65535 or len(names)!=len(parents):raise ValueError('骨架名称/父骨数量无效')
 canonical=[_canonical(n) for n in names]
 if any(not isinstance(n,str) or not n.strip() for n in names) or len(set(canonical))!=len(names):raise ValueError('骨架名称为空或重复')
 if any(type(p) is not int or p < -1 or p >= len(names) or p==i for i,p in enumerate(parents)):raise ValueError('骨架父级索引无效')
 for i in range(len(names)):
  visited=set()
  while i!=-1:
   if i in visited:raise ValueError('骨架父级循环')
   visited.add(i);i=parents[i]
 reference=np.asarray(sk.get('referencePose'),dtype='<f4')
 if reference.shape!=(len(names),10) or not np.isfinite(reference).all():raise ValueError('骨架参考姿态必须为有限 TRS')
 if np.any(np.linalg.norm(reference[:,3:7],axis=1)<1e-6):raise ValueError('骨架参考旋转无效')
 return canonical,reference

def _samples(data,sk,frames=None):
 _skeleton(sk);a=np.asarray(data,dtype='<f4')
 if a.ndim!=3 or a.shape[1:]!=(len(sk['names']),10) or not 1<=len(a)<=MAX_FRAMES or (frames is not None and len(a)!=frames) or not np.isfinite(a).all():raise ValueError('动作帧形状、数量或有限数值无效')
 return a

def _mapping(source,target):
 sn,sr=_skeleton(source);tn,tr=_skeleton(target)
 if set(sn)!=set(tn):raise ValueError('目标骨架骨骼名称不匹配，需要重定向')
 lookup={n:i for i,n in enumerate(sn)};mapping=[lookup[n] for n in tn]
 for ti,si in enumerate(mapping):
  sp=source['parents'][si];tp=target['parents'][ti]
  if (None if sp==-1 else sn[sp])!=(None if tp==-1 else tn[tp]):raise ValueError('目标骨架父级层次不匹配，需要重定向')
  # A root position difference is scene placement. Child lengths and all rotations/scales remain strict.
  if sp!=-1 and not np.allclose(sr[si,:3],tr[ti,:3],atol=TOLERANCE,rtol=0):raise ValueError('目标骨架子骨参考位移不兼容，需要重定向')
  sq=sr[si,3:7];tq=tr[ti,3:7]
  if not (np.allclose(sq,tq,atol=TOLERANCE,rtol=0) or np.allclose(sq,-tq,atol=TOLERANCE,rtol=0)):raise ValueError('目标骨架参考旋转不兼容，需要重定向')
  if not np.allclose(sr[si,7:],tr[ti,7:],atol=TOLERANCE,rtol=0):raise ValueError('目标骨架参考缩放不兼容，需要重定向')
 return mapping

def _inside(path,folder):
 p=Path(path).resolve();base=folder.resolve()
 if not p.is_relative_to(base):raise ValueError('动作缓存路径越界')
 return p

def _clip(asset,cut,role,warnings=None,diagnostic=''):
 sk=asset['skeleton'];_skeleton(sk);animation=asset['animation'];fps=animation['fps'];frames=animation['frames']
 if isinstance(fps,bool) or not isinstance(fps,(int,float)) or not math.isfinite(fps) or fps<=0 or fps>10000:raise ValueError('源 FPS 无效')
 if type(frames) is not int or not 1<=frames<=MAX_FRAMES:raise ValueError('源帧数无效')
 warning=list(warnings or [])
 if sk.get('floatSlots') and FLOAT_WARNING not in warning:warning.append(FLOAT_WARNING)
 return dict(id=_uid(),cutName=cut,actorName=role,character=asset.get('character',role.split('_')[0]),frames=frames,fps=fps,bones=len(sk['names']),skeleton=copy.deepcopy(sk),previewUnavailable=bool(asset.get('previewUnavailable')),diagnostic=diagnostic,warnings=warning,asset=asset)

def scan_cg_motions(source,settings):
 from assets import sha,save_asset
 path=Path(source).resolve()
 if not path.is_file():raise ValueError('CG 源文件不存在')
 is_bundle=path.name.lower().endswith('.cutscenebnd.dcx')
 if not is_bundle and path.suffix.lower()!='.hkx':raise ValueError('请选择 .cutscenebnd.dcx 或场景 .hkx')
 token=_uid();folder=CACHE_ROOT/token;folder.mkdir(parents=True,exist_ok=False);clips=[];warnings=[];digest=sha(path)
 if is_bundle:
  from worker import bundle_project
  project=bundle_project(str(path),folder/'bundle',settings);warnings=project.get('warnings',[])
  roles={a['id']:a for a in project['actors']}
  for cut in project['cuts']:
   for aid,binding in cut['actors'].items():
    asset=project['assets'][binding['assetId']];role=roles[aid].get('resourceName',roles[aid]['label'])
    if not re.match(r'^c\d{4}(?:_|$)',role,re.I):continue
    if not asset.get('previewUnavailable'):
     data=_read_asset(asset,folder);_samples(data,asset['skeleton'],asset['animation']['frames'])
    diagnostic=asset.get('diagnostic','')
    if asset.get('previewUnavailable') and not diagnostic:diagnostic='当前解码器不支持 '+asset.get('animationType','此动作编码')+'；未生成参考姿态替代动作'
    clips.append(_clip(asset,cut['name'],role,diagnostic=diagnostic))
 else:
  from hkx_scene import read_scene
  for track in read_scene(path,allow_opaque=True):
   if not re.match(r'^c\d{4}(?:_|$)',track['name'],re.I):continue
   opaque=bool(track.get('opaque'));data=None if opaque else _samples(track['samples'],track['skeleton']);fps=track['fps']
   frames=max(1,int(track['duration']*fps)+1) if opaque else len(data)
   asset=dict(id=_uid(),label=track['name'],character=track['name'].split('_')[0],skeleton=copy.deepcopy(track['skeleton']),animation=dict(fps=fps,frames=frames),meshes=[],source=str(path),previewUnavailable=opaque)
   if not opaque:save_asset(asset,data,folder/'poses')
   extra=[FLOAT_WARNING] if track.get('floats') is not None and np.asarray(track['floats']).shape[1] else []
   clips.append(_clip(asset,path.stem,track['name'],extra,track.get('diagnostic','')))
 if sha(path)!=digest:raise ValueError('扫描期间源文件发生变化，请重新扫描')
 doc=dict(token=token,source=str(path),sourceHash=digest,clips=clips,warnings=warnings)
 (folder/'catalog.json').write_text(json.dumps(doc,ensure_ascii=False,allow_nan=False),encoding='utf8')
 return {**doc,'clips':[{k:v for k,v in clip.items() if k!='asset'} for clip in clips]}

def _read_asset(asset,folder):
 from assets import sha
 animation=asset['animation'];frames=animation['frames'];_skeleton(asset['skeleton'])
 if type(frames) is not int or not 1<=frames<=MAX_FRAMES:raise ValueError('动作缓存帧数无效')
 path=_inside(animation['dataPath'],folder);count=frames*len(asset['skeleton']['names'])*10
 if path.stat().st_size!=count*4:raise ValueError('动作缓存数据长度不匹配')
 if animation.get('dataHash') and sha(path)!=animation['dataHash']:raise ValueError('动作缓存校验失败，请重新扫描')
 return _samples(np.fromfile(path,dtype='<f4').reshape(animation['frames'],len(asset['skeleton']['names']),10),asset['skeleton'],animation['frames'])

def extract_cg_motion(token,clip_id,start,end,target_skeleton=None):
 from assets import save_asset
 try:
  if str(uuid.UUID(token))!=token:raise ValueError()
 except (ValueError,TypeError,AttributeError):raise ValueError('无效动作目录令牌')
 folder=_inside(CACHE_ROOT/token,CACHE_ROOT);index=_inside(folder/'catalog.json',folder)
 if not index.is_file():raise ValueError('动作目录已失效，请重新扫描')
 doc=json.loads(index.read_text('utf8'));clip=next((c for c in doc['clips'] if c['id']==clip_id),None)
 if clip is None:raise ValueError('动作片段不存在')
 if clip['previewUnavailable']:raise ValueError(clip['diagnostic'] or '此动作编码尚未解码')
 if type(start) is not int or type(end) is not int or start<0 or end<start or end>=clip['frames']:raise ValueError('请选择有效的包含首尾源帧范围')
 asset=clip['asset'];data=_read_asset(asset,folder)[start:end+1].copy();sk=asset['skeleton']
 if target_skeleton is not None:data=data[:,_mapping(sk,target_skeleton),:];sk=copy.deepcopy(target_skeleton)
 result=dict(id=_uid(),label=f"{clip['actorName']} / {clip['cutName']} [{start}–{end}]",character=clip['character'],skeleton=copy.deepcopy(sk),animation=dict(fps=clip['fps'],frames=len(data)),meshes=[],source=doc['source'],sourceCG=doc['source'],sourceHash=doc['sourceHash'],sourceCut=clip['cutName'],sourceRole=clip['actorName'],sourceRange=[start,end],sourceFPS=clip['fps'],warnings=clip['warnings'])
 return save_asset(result,data,folder/'extracted')
