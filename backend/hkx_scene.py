"""Self-describing TAG0 scene adapter. Bone count and binding maps are asset data."""
from pathlib import Path
import struct,numpy as np
from tag_scene import Schema,build_scene,check_pointer_graph

def unpack10(a):return np.concatenate([a[...,0,:3],a[...,1,:],a[...,2,:3]],axis=-1)
def pack12(a):
 a=np.asarray(a);out=np.zeros(a.shape[:-1]+(3,4),dtype='<f4');out[...,0,:3]=a[...,:3];out[...,1,:]=a[...,3:7];out[...,2,:3]=a[...,7:10];return out
def read_scene(path,allow_opaque=False):
 s=Schema(path);d=s.data
 def pointer(at):
  index=struct.unpack_from('<Q',d,at)[0]
  if index>=len(s.items):raise ValueError('HKX 指针越界')
  return index
 def ptr(i,cls,field):return pointer(s.items[i][1]+s.member(cls,field).offset)
 def string(i):
  if not i:return ''
  _,off,n=s.items[i];return d[off:off+n].split(b'\0')[0].decode('utf-8')
 def arr(i,dtype,shape=None):
  if not i:return np.array([],dtype=dtype)
  _,off,n=s.items[i];data=np.frombuffer(d,dtype=dtype,count=n*(int(np.prod(shape)) if shape else 1),offset=off).copy();return data.reshape((n,*shape)) if shape else data
 skeletons={};bindings=[];animations={};decode_errors={}
 for i,(info,off,n) in enumerate(s.items):
  if not i:continue
  typ=s.types[info&0xffffff].name
  if typ=='hkaSkeleton':
   name=string(ptr(i,typ,'name'));bones=ptr(i,typ,'bones');_,bo,bn=s.items[bones];size=s.types[s.tid('hkaBone')].byte_size;field=s.member('hkaBone','name').offset
   names=[string(pointer(bo+j*size+field)) for j in range(bn)]
   skeletons[name]=dict(names=names,parents=arr(ptr(i,typ,'parentIndices'),'<i2').tolist(),referencePose=unpack10(arr(ptr(i,typ,'referencePose'),'<f4',(3,4))).tolist(),floatSlots=[])
   fs=ptr(i,typ,'floatSlots')
   if fs:
    _,o,count=s.items[fs];skeletons[name]['floatSlots']=[string(pointer(o+j*8)) for j in range(count)]
  elif typ=='hkaAnimationBinding':bindings.append(dict(name=string(ptr(i,typ,'originalSkeletonName')),animation=ptr(i,typ,'animation'),mapping=arr(ptr(i,typ,'transformTrackToBoneIndices'),'<i2').tolist(),floatMap=arr(ptr(i,typ,'floatTrackToFloatSlotIndices'),'<i2').tolist()))
  elif typ=='hkaInterleavedUncompressedAnimation':
   duration=struct.unpack_from('<f',d,off+s.member('hkaAnimation','duration').offset)[0];nt=struct.unpack_from('<i',d,off+s.member('hkaAnimation','numberOfTransformTracks').offset)[0];nf=struct.unpack_from('<i',d,off+s.member('hkaAnimation','numberOfFloatTracks').offset)[0]
   raw=arr(ptr(i,typ,'transforms'),'<f4',(3,4));samples=unpack10(raw).reshape(-1,nt,10);floats=arr(ptr(i,typ,'floats'),'<f4').reshape(len(samples),nf) if nf else np.empty((len(samples),0),dtype='<f4');animations[i]=dict(samples=samples,floats=floats,duration=duration)
  elif typ=='hkaSplineCompressedAnimation':
   from soulstruct.havok.spline_compression import SplineCompressedAnimationData
   def integer(field):return struct.unpack_from('<i',d,off+s.member(typ,field).offset)[0]
   duration=struct.unpack_from('<f',d,off+s.member('hkaAnimation','duration').offset)[0];nt=struct.unpack_from('<i',d,off+s.member('hkaAnimation','numberOfTransformTracks').offset)[0];nf=struct.unpack_from('<i',d,off+s.member('hkaAnimation','numberOfFloatTracks').offset)[0]
   if nf:
    from spline_scene import decode_spline_scene
    try:samples,floats=decode_spline_scene(arr(ptr(i,typ,'data'),'<u1'),nt,nf,integer('numFrames'),integer('maxFramesPerBlock'),integer('maskAndQuantizationSize'),arr(ptr(i,typ,'blockOffsets'),'<u4').tolist(),arr(ptr(i,typ,'floatBlockOffsets'),'<u4').tolist())
    except NotImplementedError as exc:
     if not allow_opaque:raise
     decode_errors[i]=str(exc);continue
   else:
    spline=SplineCompressedAnimationData(arr(ptr(i,typ,'data'),'<u1').tolist(),nt,integer('numBlocks'))
    frames=spline.to_interleaved_transforms(integer('numFrames'),integer('maxFramesPerBlock'));samples=np.asarray([[t.ravel() for t in frame] for frame in frames],dtype='<f4');floats=np.empty((len(samples),0),dtype='<f4')
   animations[i]=dict(samples=samples,floats=floats,duration=duration,compressed=True)
  elif typ=='hkaDeltaCompressedAnimation':raise ValueError('尚不支持 Delta 压缩场景动画')
 out=[]
 for b in bindings:
  sk=skeletons[b['name']]
  if b['animation'] not in animations:
   item=b['animation'];info,offset,count=s.items[item];animation_type=s.types[info&0xffffff].name
   message=f'{Path(path).name}：骨架 {b["name"]} 引用 {animation_type}（对象 {item}），当前解码器不支持该动画类型'
   if item in decode_errors:message+=': '+decode_errors[item]
   if not allow_opaque:raise ValueError(message)
   duration=struct.unpack_from('<f',d,offset+s.member('hkaAnimation','duration').offset)[0]
   out.append(dict(name=b['name'],skeleton=sk,samples=None,floats=None,duration=duration,fps=30,opaque=True,animationType=animation_type,diagnostic=message));continue
  a=animations[b['animation']];samples=np.tile(np.asarray(sk['referencePose'],dtype='<f4'),(len(a['samples']),1,1))
  if len(b['mapping'])!=a['samples'].shape[1]:raise ValueError('HKX 轨道数量与绑定不一致')
  for track,bone in enumerate(b['mapping']):samples[:,bone]=a['samples'][:,track]
  out.append(dict(name=b['name'],skeleton=sk,samples=samples,floats=a['floats'],duration=a['duration'],fps=(len(samples)-1)/a['duration'] if a['duration'] else 30,compressed=a.get('compressed',False)))
 return out
def write_scene(template,output,actors,camera,frames,fps):
 description=dict(actors=[],frames=frames,duration=(frames-1)/fps);arrays={}
 for a in actors:
  name=a['name'];sk=a['skeleton'];description['actors'].append(dict(name=name,bones=sk['names'],parents=sk['parents'],reference_pose=pack12(np.asarray(sk['referencePose'])).tolist()));arrays[name]=pack12(a['samples'])
 arrays['cam0010']=pack12(camera['samples']);arrays['cam0010_floats']=np.asarray(camera['fov'],dtype='<f4').reshape(frames,1)
 output=Path(output);output.parent.mkdir(parents=True,exist_ok=True);output.write_bytes(build_scene(Schema(template),description,arrays));check_pointer_graph(output);return read_scene(output)
