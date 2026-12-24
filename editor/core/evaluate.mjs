import {followsCutLens} from './native-dof.mjs';
import {inTargetOrder} from './rig-transfer.mjs';
import {actorSourceFrame,actionLayers} from './action-retiming.mjs';
import {pathPosition} from './camera-path.mjs';
import {sampleCurveKeys as interpolateKeys,quaternionSlerp} from './interpolation.mjs';
import {quaternionFromEuler} from './rotation-curves.mjs';
export {interpolateKeys,quaternionSlerp};
export const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
export function curveBounds(values){const finite=values.filter(Number.isFinite);if(!finite.length)return [0,1];const lo=Math.min(...finite),hi=Math.max(...finite),pad=Math.max((hi-lo)*.1,.01);return [lo-pad,hi+pad]}
export function pasteCue(cue,frame,duration,actorIds){const copy=structuredClone(cue);copy.id=crypto.randomUUID();delete copy.native;copy.start=clamp(Math.round(frame),0,duration-1);copy.duration=clamp(copy.duration,1,duration-copy.start);if(!actorIds.includes(copy.owner))copy.owner=null;return copy}
export function timelineZoom({zoom,nextZoom,scroll,pointer,width,title}){nextZoom=clamp(nextZoom,1,10);const oldLane=Math.max(1,width*zoom-title),newLane=Math.max(1,width*nextZoom-title),fraction=(scroll+pointer-title)/oldLane;return {zoom:nextZoom,scroll:clamp(title+fraction*newLane-pointer,0,Math.max(0,width*nextZoom-width))}}
export function quaternionMultiply(a,b){const[x,y,z,w]=a,[X,Y,Z,W]=b;return [w*X+x*W+y*Z-z*Y,w*Y-x*Z+y*W+z*X,w*Z+x*Y-y*X+z*W,w*W-x*X-y*Y-z*Z]}
export function rotateVector(v,q){const r=quaternionMultiply(quaternionMultiply(q,[...v,0]),[-q[0],-q[1],-q[2],q[3]]);return r.slice(0,3)}
export function evaluateActor(p,cut,actor,frame){
 const layers=actionLayers(cut.actors[actor.id],frame,frame>cut.duration?Infinity:cut.duration);
 if(!layers.length)throw Error('角色没有当前分镜轨道');
 let pose;
 for(const {clip,weight} of layers){
  const next=sampleActor(p,clip,frame);
  if(!pose){pose=next;continue}
  for(let i=0;i<pose.length;i+=10){
   for(const j of [0,1,2,7,8,9])pose[i+j]+=(next[i+j]-pose[i+j])*weight;
   pose.set(quaternionSlerp(Array.from(pose.subarray(i+3,i+7)),Array.from(next.subarray(i+3,i+7)),weight),i+3);
  }
 }
 return pose;
}
export function sampleActor(p,binding,frame){if(!binding)throw Error('角色没有当前分镜轨道');const asset=p.assets[binding.assetId],sk=asset.sampleRig||asset.skeleton,anim=asset.animation,n=sk.names.length;const data=asset.poseData||anim?.samples;let f=anim?actorSourceFrame(binding,frame,anim.fps||p.fps,p.fps):0;const max=(anim?.frames||1)-1;if(binding.loop&&max>0)f=((f%max)+max)%max;else f=clamp(f,0,max);const lo=Math.floor(f),hi=Math.min(lo+1,max),t=f-lo;const out=new Float64Array(n*10);for(let b=0;b<n;b++){const read=(at)=>data?Array.from(data.slice((at*n+b)*10,(at*n+b+1)*10)):sk.referencePose[b];const a=read(lo);if(t===0){out.set(a,b*10);continue}const z=read(hi),v=a.map((x,j)=>x+(z[j]-x)*t);v.splice(3,4,...quaternionSlerp(a.slice(3,7),z.slice(3,7),t));out.set(v,b*10)}const off=interpolateKeys(binding.keys?.offset,frame,binding.offset||[0,0,0]),rot=interpolateKeys(binding.keys?.rotation,frame,binding.rotation||[0,0,0,1],true);for(let b=0;b<n;b++)if(sk.parents[b]===-1){const root=sk.parents.indexOf(-1),pivot=data?Array.from(data.slice(root*10,root*10+3)):sk.referencePose[root].slice(0,3);const at=b*10,v=rotateVector(Array.from(out.slice(at,at+3)).map((x,i)=>x-pivot[i]),rot);for(let j=0;j<3;j++)out[at+j]=v[j]+pivot[j]+off[j];out.set(quaternionMultiply(rot,Array.from(out.slice(at+3,at+7))),at+3)}return inTargetOrder(asset,out)}
function activeCameraLayers(c,frame){
 const root=c.camera,active=x=>frame>=x.start&&frame<=x.end&&(frame>c.duration||x.start<(c.duration??Infinity));
 // A split base lane still holds the last completed segment in a gap.
 const held=(items,range)=>{
  if(!range||frame<=range.end)return;
  let last;
  for(const entry of items||[])if(entry.baseSegment&&entry.end<frame&&entry.end>(last?.end??range.end)&&(frame>c.duration||entry.start<(c.duration??Infinity)))last=entry;
  return last;
 };
 const overlay=root.clips?.findLast(active)||held(root.clips,root.baseCameraRange);
 const independent=!overlay||overlay.baseSegment;
 const focusClip=root.focusClips?.findLast(x=>active(x)&&(!x.baseSegment||independent))||(independent&&held(root.focusClips,root.baseFocusRange));
 return {root,overlay,focusClip};
}
// The inspector and free-view handles edit the same layer as the sampler.
export function cameraEditTarget(c,frame,property){
 const {root,overlay,focusClip}=activeCameraLayers(c,frame);
 if(property==='focus'&&focusClip)return {camera:focusClip,selection:{kind:'focus',clipId:focusClip.id}};
 if(overlay&&!(property==='focus'&&overlay.baseSegment))return {camera:overlay.camera,selection:{kind:'camera',clipId:overlay.id}};
 return {camera:root,selection:{kind:property==='focus'?'focus':'camera'}};
}
// Path controls belong to the main camera. Materialize only a pasted path
// on its first manual position edit. Keep its control points for undo.
export function editableShotPosition(c,frame){
 const {camera,selection}=cameraEditTarget(c,frame,'position');
 if(!camera.path?.enabled)return camera;
 if(!selection.clipId)throw Error('机位由三维路径驱动，请在路径运镜中编辑控制点，或先停用 / 烘焙路径。');
 const path=camera.path,span=c.camera.clips.find(x=>x.id===selection.clipId);
 const start=Math.max(0,Math.floor(span.start)),end=Math.ceil(span.end);
 if(end-start>100000)throw Error('路径烘焙超过 100000 帧');
 camera.keys??={};
 const position=(camera.keys.position||[]).filter(k=>k.frame<start||k.frame>end);
 for(let f=start;f<=end;f++)position.push({frame:f,value:evaluateCamera({camera},f).position,mode:'linear'});
 camera.keys.position=position.sort((a,b)=>a.frame-b.frame);
 path.enabled=false;
 return camera;
}
export function evaluateCamera(c,frame){
 const {root,overlay,focusClip}=activeCameraLayers(c,frame),base=overlay?.camera||root,k=base.keys||{};
 const inLane=range=>range?clamp(frame,range.start,range.end):frame;
 const time=overlay?inLane(overlay):inLane(root.baseCameraRange),focusTime=overlay&&!overlay.baseSegment?frame:inLane(root.baseFocusRange);
 const result={...base,
  position:base.path?.enabled&&time>=base.path.start&&time<=base.path.end?pathPosition(base.path,interpolateKeys(base.path.progress,time,(time-base.path.start)/(base.path.end-base.path.start))):interpolateKeys(k.position,time,base.position),
  rotation:k.rotationEuler?.length?quaternionFromEuler(interpolateKeys(k.rotationEuler,time,[0,0,0])):interpolateKeys(k.rotation,time,base.rotation,true),
  fovH:interpolateKeys(k.fovH,time,base.fovH),focus:interpolateKeys(k.focus,focusTime,base.focus)};
if(overlay?.baseSegment){
 result.focus=interpolateKeys(root.keys?.focus,focusTime,root.focus);
 result.focusTarget=root.focusTarget;
}
if(root.nativeDof&&(!result.nativeDof||followsCutLens(root,overlay?.camera)))result.nativeDof=root.nativeDof;if(focusClip){
 result.focus=interpolateKeys(focusClip.keys?.focus,inLane(focusClip),focusClip.focus);
 result.focusTarget=focusClip.focusTarget;
}
// An imported focus trajectory often carries a placeholder blur=0. Only
// explicit preview edits participate. Latest edit wins in the shared span.
const candidates=[overlay?.camera,focusClip,...(focusClip?.baseSegment?[]:[root])].filter(Boolean);
const owner=candidates.filter(x=>x.previewDofMode||x.keys?.blur?.length)
 .sort((a,b)=>(b.previewRevision||0)-(a.previewRevision||0)||Number(!!b.previewDofMode)-Number(!!a.previewDofMode))[0]
 ||(focusClip?.baseSegment?focusClip:base.lookPolicy==='destination'?root:base);
result.blur=interpolateKeys(owner.keys?.blur,owner===root?inLane(root.baseFocusRange):owner===focusClip?inLane(focusClip):time,owner.blur||0);
result.previewDofMode=owner.previewDofMode||(owner.keys?.blur?.length?'manual':undefined);
if(result.nativeDof?.mode==='inherit'&&result.nativeDof.segments?.length){const s=result.nativeDof.segments.find(s=>frame>=s.start&&frame<s.end+1);if(s)result.nativeDof={...result.nativeDof,...s,mode:'override'}}return result}
export function cueCrossings(c,from,to,{seek=false}={}){if(seek||to<from)return [];return c.events.filter(e=>e.start<(c.duration??Infinity)&&e.start>from&&e.start<=to&&e.enabled!==false)}
export function setKey(keys,frame,value,mode='linear'){const existing=(keys||[]).find(k=>k.frame===frame),result=(keys||[]).filter(k=>k.frame!==frame);result.push(existing?{...structuredClone(existing),value:structuredClone(value)}:{frame,value:structuredClone(value),mode});return result.sort((a,b)=>a.frame-b.frame)}


export function prioritizePreview(root,target,mode='manual'){
 const lanes=[root,...(root.clips||[]).map(c=>c.camera),...(root.focusClips||[])];
 target.previewRevision=1+Math.max(...lanes.map(x=>x?.previewRevision||0));
 target.previewDofMode=mode;
}
