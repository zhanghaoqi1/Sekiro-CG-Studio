"""Scene spline blocks with interspersed float masks and lossless static float tracks.

Use the native block offsets, not a sequential skeletal-only reader: float masks
precede transform payloads and float payloads separate adjacent transform blocks.
Unsupported scalar encodings remain explicit, never substituted with camera defaults.
"""
import struct
import numpy as np

def decode_spline_scene(data,nt,nf,frames,max_frames,mask_size,block_offsets,float_offsets):
 from soulstruct.havok.spline_compression import SplineCompressedAnimationData
 data=bytes(data);count=len(block_offsets)
 if count<1 or len(float_offsets)!=count or frames<1 or max_frames<2 or nt<0 or nf<1 or mask_size<nt*4+nf:
  raise ValueError('Invalid spline scene block metadata')
 if block_offsets[0]!=0 or any(a>=b for a,b in zip(block_offsets,block_offsets[1:])):
  raise ValueError('Invalid spline block offsets')
 spline=object.__new__(SplineCompressedAnimationData);spline.blocks=[];values=[]
 for bi,bo in enumerate(block_offsets):
  end=block_offsets[bi+1] if bi+1<count else len(data);fp=bo+float_offsets[bi]
  if not 0<=bo<=bo+mask_size<=fp<=end<=len(data):raise ValueError('Spline scene block outside data')
  flags=data[bo+nt*4:bo+nt*4+nf]
  if any(flag!=3 for flag in flags):raise NotImplementedError('Unsupported spline float mask: '+','.join(hex(flag) for flag in flags))
  if fp+nf*4>end:raise ValueError('Truncated spline float payload')
  floats=struct.unpack_from('<'+'f'*nf,data,fp)
  if not np.isfinite(floats).all():raise ValueError('Non-finite spline float payload')
  # Reframe this transform block for Soulstruct's transform-only reader.
  header=data[bo:bo+nt*4];clean=header+bytes((-len(header))%4)+data[bo+mask_size:fp]
  clean+=bytes((-len(clean))%16)
  block=SplineCompressedAnimationData(list(clean),nt,1);spline.blocks.append(block.blocks[0]);values.append(floats)
 transforms=spline.to_interleaved_transforms(frames,max_frames)
 samples=np.asarray([[t.ravel() for t in frame] for frame in transforms],dtype='<f4').reshape(frames,nt,10)
 indices=np.minimum(np.arange(frames)//(max_frames-1),count-1)
 floats=np.asarray(values,dtype='<f4')[indices]
 if not np.isfinite(samples).all():raise ValueError('Non-finite spline transform samples')
 return samples,floats
