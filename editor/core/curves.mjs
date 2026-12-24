// Pure operations for the curve editor; no project or UI state lives here.
import {clamp,interpolateKeys} from './evaluate.mjs';
import {recalculateAutoTangents} from './bezier.mjs';
// The source arrays remain intact for sampling. Recompute after a duration change or split.
export function editableCameraKeys(cut,property,keys){
 if(property==='actionSpeed')return keys;
 const range=['focus','blur'].includes(property)?cut.camera.baseFocusRange:cut.camera.baseCameraRange;
 const start=Math.max(0,range?.start??0),end=Math.min(cut.duration,range?.end??cut.duration);
 return keys.filter(k=>Number.isSafeInteger(k.frame)&&k.frame>=start&&k.frame<=end&&!k.contextOnly);
}

// Keep one strict neighbour on each side, including for hold at an exact endpoint.
// Never rewrite times, resample, change tangents or re-enable disabled lanes.
export function tidyCameraKeys(cut){
 const cam=cut.camera,tracks={},duration=cut.duration;
 let removed=0;
 for(const name of ['position','rotation','rotationEuler','fovH','focus','blur']){
  const focus=name==='focus'||name==='blur',keys=cam.keys?.[name];
  if(!keys?.length||cam[focus?'baseFocusClipEnabled':'baseClipEnabled']===false)continue;
  const range=cam[focus?'baseFocusRange':'baseCameraRange'];
  if(range&&(range.start>duration||range.end<0))continue;
  if(keys.some((k,i)=>!Number.isFinite(k.frame)||(i&&keys[i-1].frame>=k.frame)))continue;
  const first=Math.max(0,keys.findLastIndex(k=>k.frame<0));
  const after=keys.findIndex(k=>k.frame>duration);
  const next=keys.slice(first,after<0?keys.length:after+1);
  if(next.length<keys.length){tracks[name]=next;removed+=keys.length-next.length}
 }
 return {tracks,removed};
}
export const curveValue=(key,axis)=>Array.isArray(key.value)?key.value[axis]:key.value;
function assign(key,axis,value,property){
 if(property==='fovH')value=clamp(value,5,150);
 if(property==='pathProgress')value=clamp(value,0,1);
 if(property==='blur')value=clamp(value,0,100);
 if(Array.isArray(key.value))key.value[axis]=value;else key.value=value;
}
export function zoomCurveRange(bounds,factor,anchor){
 if(!Number.isFinite(factor)||factor<=0)return [...bounds];
 return bounds.map(v=>anchor+(v-anchor)/factor);
}
export function curveScrollModel(view,home,pixels,reverse=false){
 const low=Math.min(view[0],home[0]),high=Math.max(view[1],home[1]),span=view[1]-view[0];
 pixels=Math.max(1,pixels);
 return {low,high,span,pixels,reverse,visible:high-low>span*(1+1e-8),content:pixels*(high-low)/span,offset:(reverse?high-view[1]:view[0]-low)/span*pixels};
}
export function scrollCurveRange(model,offset){
 const {low,high,span,pixels,reverse,content}=model;
 const distance=clamp(offset,0,Math.max(0,content-pixels))*span/pixels;
 return reverse?[high-distance-span,high-distance]:[low+distance,low+distance+span];
}
export function sampleCurveValues(keys,frames,axis,fallback){
 const sorted=[...keys].sort((a,b)=>a.frame-b.frame);
 return frames.map(frame=>{
  if(!sorted.length)return fallback;
  if(frame<=sorted[0].frame)return curveValue(sorted[0],axis);
  if(frame>=sorted.at(-1).frame)return curveValue(sorted.at(-1),axis);
  let lo=1,hi=sorted.length-1;
  while(lo<hi){const mid=(lo+hi)>>1;if(sorted[mid].frame<frame)lo=mid+1;else hi=mid}
  const value=interpolateKeys([sorted[lo-1],sorted[lo]],frame,fallback);
  return Array.isArray(value)?value[axis]:value;
 });
}
export function keysInCurveBox(keys,axis,{frames,values}){
 const [f0,f1]=[Math.min(...frames),Math.max(...frames)], [v0,v1]=[Math.min(...values),Math.max(...values)];
 return keys.filter(k=>k.frame>=f0&&k.frame<=f1&&curveValue(k,axis)>=v0&&curveValue(k,axis)<=v1).map(k=>k.frame);
}
export function offsetCurveKeys(keys,frames,axis,delta,property){
 const selected=new Set(frames),result=structuredClone(keys);
 if(!Number.isFinite(delta))return result;
 for(const k of result)if(selected.has(k.frame))assign(k,axis,curveValue(k,axis)+delta,property);
 return result;
}
// Move records atomically. Free Bezier controls are endpoint-relative and travel
// unchanged with their key; automatic controls depend on the new time spacing.
export function translateCurveKeys(keys,frames,{frameDelta=0,valueDelta=0,axis=0,property,duration}={}){
 if(!Array.isArray(keys)||!Array.isArray(frames)||!Number.isSafeInteger(duration)||duration<0||!Number.isSafeInteger(frameDelta)||!Number.isFinite(valueDelta)||!Number.isSafeInteger(axis)||axis<0)throw new Error('关键帧移动参数无效：时间必须为整数，数值必须有限。');
 const source=new Set(),selected=new Set(frames);
 for(const key of keys){
  if((!Number.isFinite(key.frame)||(!Number.isSafeInteger(key.frame)&&!key.fractionalTiming))||(key.frame<0&&!key.contextOnly)||source.has(key.frame))throw new Error('关键帧时间必须是互不重复的非负整数。');
  source.add(key.frame);
  if(!Number.isFinite(curveValue(key,axis)))throw new Error('曲线轴或关键帧数值无效。');
 }
 if(selected.size!==frames.length||frames.some(frame=>!Number.isSafeInteger(frame)||!source.has(frame)))throw new Error('所选关键帧时间无效或重复。');
 if(!frames.length)return {keys:structuredClone(keys),frameDelta:0,frames:[]};
 let first=Infinity,last=0;for(const frame of frames){first=Math.min(first,frame);last=Math.max(last,frame)}
 if(last-first>duration)throw new Error('所选关键帧跨度超过分镜时长，无法整组移入范围；移动已取消。');
 frameDelta=clamp(frameDelta,-first,duration-last);
 const destinations=frames.map(frame=>frame+frameDelta),unselected=new Set(keys.filter(k=>!selected.has(k.frame)).map(k=>k.frame));
 if(destinations.some(frame=>unselected.has(frame)))throw new Error('关键帧移动冲突：目标帧已有未选中的点；整组移动已取消。');
 let result=structuredClone(keys);
 for(const key of result)if(selected.has(key.frame)){
  const value=curveValue(key,axis)+valueDelta;
  if(!Number.isFinite(value))throw new Error('移动后的关键帧数值无效。');
  if(valueDelta!==0)assign(key,axis,value,property);key.frame+=frameDelta;
 }
 result.sort((a,b)=>a.frame-b.frame);
 const axes=frameDelta!==0?Array.from({length:Array.isArray(result[0]?.value)?result[0].value.length:1},(_,i)=>i):[axis];
 if(property!=='rotationQuaternion')for(const changedAxis of axes)result=recalculateAutoTangents(result,changedAxis);
 return {keys:result,frameDelta,frames:destinations};
}
// Link only records authored at selected source times. In particular, a dormant
// raw quaternion track remains sparse and retains its original quaternion data.
export function translateLinkedCurveKeys(camera,property,keys,frames,options){
 const active=translateCurveKeys(keys,frames,{...options,property}),activeName=property==='rotation'?'rotationEuler':property;
 const tracks={[activeName]:active.keys};let changed=JSON.stringify(active.keys)!==JSON.stringify(keys);
 if(active.frameDelta===0)return {...active,tracks,changed};
 const cameraProperties=camera.path?.enabled?['pathProgress','rotation','fovH']:['position','rotation','fovH'];
 const properties=['focus','blur'].includes(property)?['focus','blur']:cameraProperties;
 for(const other of properties){
  if(other===property)continue;
  const name=other==='rotation'?(camera.keys.rotationEuler?.length?'rotationEuler':'rotation'):other;
  const source=other==='pathProgress'?camera.path?.progress:camera.keys[name];
  if(!source?.length)continue;
  const times=new Set(source.map(k=>k.frame)),selected=frames.filter(f=>times.has(f));if(!selected.length)continue;
  const moved=translateCurveKeys(source,selected,{...options,frameDelta:active.frameDelta,valueDelta:0,axis:0,property:name==='rotation'?'rotationQuaternion':other});
  if(moved.frameDelta!==active.frameDelta)throw new Error('关联关键帧无法使用同一时间偏移；整组移动已取消。');
  tracks[name]=moved.keys;changed ||= JSON.stringify(source)!==JSON.stringify(moved.keys);
 }
 return {...active,tracks,changed};
}
export function smoothCurveKeys(keys,frames,axis,{strength=.5,iterations=1,property}={}){
 const selected=new Set(frames),result=structuredClone(keys),sorted=[...result].sort((a,b)=>a.frame-b.frame);
 strength=Number.isFinite(strength)?clamp(strength,0,1):.5;
 iterations=Number.isFinite(iterations)?clamp(Math.round(iterations),1,20):1;
 for(let pass=0;pass<iterations;pass++){
  const before=sorted.map(k=>curveValue(k,axis));
  for(let i=1;i<sorted.length-1;i++){
   const a=sorted[i-1],k=sorted[i],b=sorted[i+1];
   if(![a,k,b].every(key=>selected.has(key.frame))||a.mode==='hold'||k.mode==='hold'||b.frame<=a.frame)continue;
   const target=before[i-1]+(before[i+1]-before[i-1])*(k.frame-a.frame)/(b.frame-a.frame);
   if(Number.isFinite(target)&&Number.isFinite(before[i]))assign(k,axis,before[i]+strength*(target-before[i]),property);
  }
 }
 return result;
}
