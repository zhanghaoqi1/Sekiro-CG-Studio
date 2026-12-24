import {evaluateCamera,interpolateKeys,setKey,cameraEditTarget} from './evaluate.mjs'
import {setCameraRotation} from './rotation-curves.mjs'
import {resolveActorClip} from './action-retiming.mjs'

export function actorClip(c,s,f){
 const base=c.actors[s.id]
 if(!base)return
 if(s.clipId==='primary'||(s.clipId&&s.clipId===base.id))return base
 return s.clipId?base.clips?.find(b=>b.id===s.clipId):resolveActorClip(base,f,f>c.duration?Infinity:c.duration)
}
export function actorPose(b,f){
 return {
  offset:interpolateKeys(b.keys?.offset,f,b.offset||[0,0,0]),
  rotation:interpolateKeys(b.keys?.rotation,f,b.rotation||[0,0,0,1],true)
 }
}
export function keyAction(c,list,frame){
 const f=Math.round(frame),s=list[0]
 if(!Number.isSafeInteger(f)||f<0)return ''
 for(const item of list){
  if(!item.clipId||!['camera','focus'].includes(item.kind))continue
  const span=(item.kind==='focus'?c.camera.focusClips:c.camera.clips)?.find(v=>v.id===item.clipId)
  if(!span||f<span.start||f>span.end)return ''
 }
 if(list.length===2&&['camera','focus'].every(kind=>list.some(i=>i.kind===kind)))return '相机与焦点'
 if(list.length!==1)return ''
 if(s.kind==='actor'){
  const b=actorClip(c,s,f)
  return b&&b.start<=f&&f<=b.end?'角色变换':''
 }
 return ({camera:'相机',focus:'焦点',none:'相机'})[s.kind]||''
}

// Resolve explicit spans by ID. An implicit selection follows the visible shot layer.
function shot(c,s,f,focus){
 const root=c.camera
 if(!s.clipId)return cameraEditTarget(c,f,focus?'focus':'position').camera
 const clip=(focus?root.focusClips:root.clips)?.find(v=>v.id===s.clipId)
 if(!clip||f<clip.start||f>clip.end)throw Error('请先将播放头移到选中的片段内。')
 return focus?clip:clip.camera
}
export function writeSelectionKeys(c,list,frame,mode='linear',pose){
 const f=Math.round(frame),action=keyAction(c,list,f)
 if(!action||!Number.isSafeInteger(f)||f<0)throw Error('请选中当前帧的动作、相机或焦点片段。')
 for(const s of list){
  if(s.kind==='actor'){
   const b=actorClip(c,s,f),values=pose||actorPose(b,f)
   b.keys??={}
   for(const name of ['offset','rotation'])if(values[name]){
    if(!values[name].every(Number.isFinite))throw Error('角色变换数值无效')
    b.keys[name]=setKey(b.keys[name],f,values[name],mode)
   }
   continue
  }
  const focus=s.kind==='focus',cam=shot(c,s,f,focus)
  const value=s.clipId?evaluateCamera({camera:cam},f):evaluateCamera(c,f)
  cam.keys??={}
  if(focus){
   if(cam===c.camera)cam.baseFocusClipEnabled=true
   cam.keys.focus=setKey(cam.keys.focus,f,value.focus,mode)
   continue
  }
  if(cam===c.camera)cam.baseClipEnabled=true
  const path=cam.path
  if(path?.enabled){
   const t=path.end>path.start?(f-path.start)/(path.end-path.start):0
   path.progress=setKey(path.progress,f,interpolateKeys(path.progress,f,t),mode)
  }else cam.keys.position=setKey(cam.keys.position,f,value.position,mode)
  setCameraRotation(cam,f,value.rotation,mode)
  cam.keys.fovH=setKey(cam.keys.fovH,f,value.fovH,mode)
 }
 return action
}
