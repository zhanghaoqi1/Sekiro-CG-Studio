from pathlib import Path,PureWindowsPath
import json,hashlib,uuid,subprocess,math,re
import numpy as np

def identifier():return str(uuid.uuid4())
def resolve_skin_indices(indices,palette,flver0):
 return np.asarray(palette,dtype=int)[np.asarray(indices,dtype=int)] if flver0 and palette is not None else np.asarray(indices,dtype=int)
def sha(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()
def validate_skeleton(s):
 n=len(s['names']);parents=s['parents']
 if n==0 or len(parents)!=n or len(s['referencePose'])!=n:raise ValueError('骨架数组数量不一致')
 state=[0]*n
 for p in parents:
  if p< -1 or p>=n:raise ValueError('骨架父级越界')
 for i in range(n):
  j=i;chain=[]
  while j>=0 and state[j]!=2:
   if state[j]==1:raise ValueError('骨架包含循环 cycle')
   state[j]=1;chain.append(j);j=parents[j]
  for k in chain:state[k]=2
 return True
def protect_output(output,sources,game=None):
 out=Path(output).resolve()
 if any(out==Path(p).resolve() for p in sources if p):raise ValueError('输出不能覆盖源文件')
 if game:
  for name in ('EFmods','mods','Malevolence'):
   base=(Path(game)/name).resolve()
   if out==base or base in out.parents:raise ValueError('导出到工程目录，不能直接覆盖当前 mod')
 return out
def motion_asset(d,character):
 bones=d['skeleton']['bones'];s=dict(names=[b['name'] for b in bones],parents=[b['parent'] for b in bones],referencePose=[b['translation']+b['rotation']+b['scale'] for b in bones]);validate_skeleton(s)
 data=np.tile(np.asarray(s['referencePose'],dtype='<f4'),(d['frameCount'],1,1))
 mapping=d['trackBoneIndices']
 if len(set(mapping))!=len(mapping) or any(i<0 or i>=len(bones) for i in mapping):raise ValueError('动作轨道映射不完整或越界')
 for f,row in enumerate(d['frames']):
  for j,track in enumerate(row):data[f,mapping[j]]=track['translation']+track['rotation']+track['scale']
 root=d.get('rootMotion')
 if root:
  if len(root)!=len(data):raise ValueError('根运动采样数量与动作不一致')
  for f,(x,y,z,yaw) in enumerate(root):
   q=np.array([0,math.sin(yaw/2),0,math.cos(yaw/2)])
   for b,p in enumerate(s['parents']):
    if p!=-1:continue
    tx,ty,tz=data[f,b,:3];data[f,b,:3]=[math.cos(yaw)*tx+math.sin(yaw)*tz+x,ty+y,-math.sin(yaw)*tx+math.cos(yaw)*tz+z]
    X,Y,Z,W=data[f,b,3:7];a,bq,c,w=q;data[f,b,3:7]=[w*X+a*W+bq*Z-c*Y,w*Y-a*Z+bq*W+c*X,w*Z+a*Y-bq*X+c*W,w*W-a*X-bq*Y-c*Z]
 if not np.isfinite(data).all():raise ValueError('动作包含非有限数值')
 return dict(id=identifier(),character=character,label=character,skeleton=s,animation=dict(fps=float(d['frameRate']),frames=len(data)),rootMotionBaked=bool(root),meshes=[]),data
def save_asset(a,data,cache):
 cache=Path(cache);cache.mkdir(parents=True,exist_ok=True);target=cache/(a['id']+'.pose.bin');np.asarray(data,dtype='<f4').tofile(target);a['animation']['dataPath']=str(target);a['animation']['dataHash']=sha(target);return a
def run_native(c,action,**args):
 req=Path(args.pop('requestDir',Path(__file__).resolve().parents[1]/'work'));req.mkdir(parents=True,exist_ok=True)
 file=req/(identifier()+'.request.json');out=file.with_suffix('.result.json');payload=dict(c,action=action,result=str(out),**args);file.write_text(json.dumps(payload,ensure_ascii=False),encoding='utf-8')
 p=subprocess.run([c['powershell'],'-NoProfile','-File',str(Path(__file__).with_name('native.ps1')),'-Request',str(file)],capture_output=True,text=True,encoding='utf-8',errors='replace',creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
 if p.returncode:raise RuntimeError((p.stderr or p.stdout)[-6000:])
 return json.loads(out.read_text('utf-8-sig'))
def read_binder(path):
 from soulstruct.containers import Binder
 return Binder.from_path(path)
def list_animations(path):
 path=Path(path);rows=[]
 sources=[path]
 if re.fullmatch(r'c\d{4}\.anibnd(?:\.dcx)?',path.name,re.I):sources+=sorted(path.parent.glob(path.name.split('.')[0]+'_*.anibnd.dcx'))
 for source in sources:
  b=read_binder(source)
  for e in b.entries:
   name=PureWindowsPath(e.path).name
   if re.match(r'^a\d+_\d+\.hkx$',name,re.I):rows.append(dict(id=e.entry_id,name=name,member=e.path,archive=str(source.resolve()),bytes=len(e.data)))
 return sorted(rows,key=lambda x:x['name'])
def decode_animation(path,member,cache,c,skeleton_path=None):
 path=Path(path);cache=Path(cache);cache.mkdir(parents=True,exist_ok=True)
 if path.name.lower().endswith(('.anibnd.dcx','.anibnd')):
  b=read_binder(path);entry=next((e for e in b.entries if e.path==member or PureWindowsPath(e.path).name==member),None)
  if entry is None:
   found=next((r for r in list_animations(path) if r['name']==member or r['member']==member),None)
   if found:return decode_animation(found['archive'],found['member'],cache,c,skeleton_path)
   raise ValueError('动画库内没有所选动作，请根据实际 HKX 名称选择')
  sk=next((e for e in b.entries if PureWindowsPath(e.path).name.lower()=='skeleton.hkx'),None)
  cp=next((e for e in b.entries if e.path.lower().endswith('.compendium')),None)
  if not sk or not cp:
   prefix=re.match(r'c\d{4}',path.name,re.I)
   base=path.parent/((prefix.group(0) if prefix else path.stem)+'.anibnd.dcx')
   if base.is_file() and base!=path:
    main=read_binder(base)
    sk=sk or next((e for e in main.entries if PureWindowsPath(e.path).name.lower()=='skeleton.hkx'),None)
    cp=cp or next((e for e in main.entries if e.path.lower().endswith('.compendium')),None)
  if not sk and not skeleton_path:raise ValueError('动画库没有 skeleton.hkx，请指定角色骨架文件')
  anim=cache/'animation.hkx';anim.write_bytes(entry.data)
  skeleton=Path(skeleton_path) if skeleton_path else cache/'skeleton.hkx'
  if sk and not skeleton_path:skeleton.write_bytes(sk.data)
  comp=cache/'types.compendium'
  if cp:comp.write_bytes(cp.data)
  comp_arg=str(comp) if cp else '-'
 else:
  anim=path;skeleton=Path(skeleton_path or '')
  if not skeleton.is_file():raise ValueError('独立动作 HKX 需要对应 skeleton.hkx')
  comp_arg='-'
 decoder=Path(c['decoder'])
 if not decoder.is_file():raise ValueError('尚未配置可用的 HKX 动作解码器，请打开设置选择 SekiroMotionDecoder.exe')
 output=cache/'decoded.motion.json'
 args=[str(decoder),str(anim),comp_arg,str(skeleton),str(output)]
 if c.get('decoderHost')=='powershell':args=[c['powershell'],'-NoProfile','-File',str(Path(__file__).with_name('decode.ps1')),'-Decoder',str(decoder.with_suffix('.dll')),'-Animation',str(anim),'-Compendium',comp_arg,'-Skeleton',str(skeleton),'-Output',str(output)]
 p=subprocess.run(args,capture_output=True,text=True,encoding='utf-8',errors='replace',creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
 if p.returncode:raise ValueError('HKX 动作解码失败：'+(p.stderr or p.stdout)[-2500:])
 d=json.loads(output.read_text('utf-8-sig'));prefix=re.match(r'c\d{4}',path.name,re.I);a,data=motion_asset(d,prefix.group(0) if prefix else path.name.split('.')[0]);a['source']=str(path.resolve());a['sourceHash']=sha(path);a['member']=member;return save_asset(a,data,cache)
def wolf_model_parts(source,c,skip_categories=()):
 game=Path(c['gameDirectory']);source=Path(source)
 roots=list(dict.fromkeys([source.parent.parent/'parts',game/'EFmods/parts',game/'mods/parts',game/'parts']))
 parts=[]
 for name in ('fc_m_0200','am_m_9000','bd_m_9000','lg_m_9000'):
  if name[:3] in skip_categories:continue
  found=next((root/(name+'.partsbnd.dcx') for root in roots if (root/(name+'.partsbnd.dcx')).is_file()),None)
  if found is None:raise ValueError('狼的 chrbnd 仅含骨架，需要身体部件：缺少 '+name+'.partsbnd.dcx；请检查游戏目录设置或手动选择 parts 文件')
  parts.append(found)
 return parts

def extract_models(paths,cache,c):
 results=[];explicit={Path(p).name.lower()[:3] for p in paths if '.partsbnd' in Path(p).name.lower()}
 for source in paths:
  meshes=_extract_models([source],cache,c)
  if not meshes and Path(source).name.lower().startswith('c0000.'):
   parts=wolf_model_parts(source,c,explicit)
   if parts:meshes=_extract_models(parts,cache,c)
  results.extend(meshes)
 if not results:raise ValueError('所选文件没有可显示的模型网格；请选择 chrbnd、partsbnd 或 FLVER 模型，贴图包和纯骨架不能作为身体模型')
 return results

def _extract_models(paths,cache,c):
 from soulstruct.flver import FLVER
 cache=Path(cache);cache.mkdir(parents=True,exist_ok=True);results=[]
 for source in paths:
  path=Path(source)
  if path.suffix.lower()=='.flver':entries=[(path.name,path.read_bytes())]
  else:entries=[(e.path,e.data) for e in read_binder(path).entries if e.path.lower().endswith(('.flver','.flver.dcx'))]
  for name,raw in entries:
   flver=FLVER.from_bytes(raw)
   if not flver.meshes:continue
   bones=flver.bones;worlds=[]
   def world(i,chain=None):
    if i in (chain or []):raise ValueError('FLVER 骨架循环')
    b=bones[i]
    from soulstruct.utilities.maths import Matrix3
    local=np.eye(4);local[:3,:3]=np.asarray(Matrix3.from_euler_angles_rad(b.rotate,order='xzy').data,dtype=float)@np.diag(list(b.scale));local[:3,3]=list(b.translate)
    return world(b.parent_bone_index,(chain or [])+[i])@local if b.parent_bone_index>=0 else local
   worlds=[world(i).tolist() for i in range(len(bones))]
   positions=[];normals=[];indices=[];weights=[];triangles=[];groups=[];offset=0
   for mi,mesh in enumerate(flver.meshes):
    def field(key):
     for va in mesh.vertex_arrays:
      if key in va.array.dtype.names:return va.array[key]
     return None
    pos=field('position')
    if pos is None:continue
    count=len(pos);ix=field('bone_indices');w=field('bone_weights')
    if ix is None:ix=field('normal_w')
    if ix is None:ix=np.full((count,1),mesh.default_bone_index)
    ix=np.asarray(ix).reshape(count,-1)[:,:4];ix=np.pad(ix,((0,0),(0,4-ix.shape[1])))
    if w is None:w=np.tile([1,0,0,0],(count,1))
    w=np.asarray(w,dtype=float).reshape(count,-1)[:,:4];w=np.pad(w,((0,0),(0,4-w.shape[1])));w=np.maximum(w,0);zero=w.sum(1)<1e-8;w[zero,0]=1;ix[w<1e-8]=0
    ix=resolve_skin_indices(ix,mesh.bone_indices,flver.version.is_flver0())
    if np.any(ix<0) or np.any(ix>=len(bones)):raise ValueError('FLVER 蒙皮索引越界')
    tri=np.asarray(mesh.triangulate_flver2(),dtype=np.int32).reshape(-1,3);tri=tri[(tri[:,0]!=tri[:,1])&(tri[:,1]!=tri[:,2])&(tri[:,0]!=tri[:,2])]
    mat=mesh.material.name or '';mask=re.search(r'#(\d+)#',mat)
    groups.append(dict(start=sum(len(t)*3 for t in triangles),count=len(tri)*3,name=mat,mask=int(mask.group(1)) if mask else None))
    prepared=np.asarray(pos[:,:3],dtype='<f4').copy();normal=field('normal');prepared_norm=np.asarray(normal[:,:3],dtype='<f4').copy() if normal is not None else np.zeros((count,3),dtype='<f4')
    if not mesh.is_dynamic:
     for bi in np.unique(ix[:,0]):
      use=ix[:,0]==bi;matrix=np.asarray(worlds[bi]);prepared[use]=(matrix[:3,:3]@prepared[use].T).T+matrix[:3,3];prepared_norm[use]=(matrix[:3,:3]@prepared_norm[use].T).T
    positions.append(prepared);normals.append(prepared_norm);indices.append(ix.astype('<u2'));weights.append((w/w.sum(1)[:,None]).astype('<f4'));triangles.append(tri+offset);offset+=count
   if not positions:continue
   target=cache/(identifier()+'.mesh.bin');parts=[np.concatenate(positions).astype('<f4'),np.concatenate(normals).astype('<f4'),np.concatenate(indices).astype('<u2'),np.concatenate(weights).astype('<f4'),np.concatenate(triangles).astype('<u4')];blob=b''.join(a.tobytes() for a in parts);target.write_bytes(blob)
   dummy=[]
   for d in flver.dummies:
    dummy.append(dict(id=d.reference_id,parent=d.parent_bone_index,attach=d.attach_bone_index,position=list(d.translate),forward=list(d.forward),up=list(d.upward)))
   results.append(dict(id=identifier(),label=PureWindowsPath(name).name,dataPath=str(target),vertices=offset,indexCount=sum(a.size for a in triangles),boneNames=[b.name for b in bones],boneParents=[b.parent_bone_index for b in bones],bindWorld=worlds,groups=groups,dummies=dummy,source=str(path.resolve())))
 return results
