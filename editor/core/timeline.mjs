import {shiftShotBody} from './shot-clips.mjs';
// Timeline operations shared by duration and clip editing.
import {clamp} from './evaluate.mjs';
export function resizeTimelineClip(start,duration,delta,edge,limit){
 const end=Math.min(limit,start+duration);delta=Math.round(delta);
 if(edge==='start'){const next=clamp(start+delta,0,end-1);return {start:next,duration:end-next}}
 if(edge==='end')return {start,duration:clamp(duration+delta,1,limit-start)};
 duration=Math.min(duration,limit);return {start:clamp(start+delta,0,limit-duration),duration};
}
export function setCutDuration(c,duration){
 if(!Number.isSafeInteger(duration)||duration<1)throw Error('分镜帧数必须是正整数');
 // Capture the original base lane spans once, including on old projects.
 for(const key of ['baseCameraRange','baseFocusRange'])if(c.camera)c.camera[key]??={start:0,end:c.duration};
 c.duration=duration;
 return c;
}
export function moveBaseLane(c,kind,start,duration,edge){
 const cam=c.camera,key=kind==='camera'?'baseCameraRange':'baseFocusRange';
 const range=cam[key]??{start:0,end:c.duration},delta=start-range.start;
 if(edge==='move')shiftShotBody(cam,delta,kind);
 cam[key]={start,end:start+duration};
}
