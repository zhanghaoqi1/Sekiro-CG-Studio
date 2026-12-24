import {Quaternion,Vector3} from 'three';
import {sampleActor} from './evaluate.mjs';
import {actorSourceFrame} from './action-retiming.mjs';
import {shiftActorTransform} from './batch-keys.mjs';

export function splitAction(project,track,clip,at){
 if(!clip||!Number.isSafeInteger(at)||at<=clip.start||at>=clip.end)throw Error('请把播放头放在所选动作的首尾之间');
 const fps=project.assets[clip.assetId].animation?.fps||project.fps;
 const sourceStart=actorSourceFrame(clip,at,fps,project.fps);
 const {clips,modelMasks,nativeModelMasks,autoSeam,...fields}=clip;
 const right=structuredClone(fields);
 right.id=crypto.randomUUID();right.start=at;right.sourceStart=sourceStart;
 right.splitGroup=clip.splitGroup??crypto.randomUUID();
 // Retain both sides of every keyed segment as interpolation context.
 // The two sets are independent and never share writable key objects.
 clip.end=at;clip.splitGroup=right.splitGroup;
 (track.clips??=[]).push(right);
 return right;
}
function rootAt(project,clip,frame){
 const asset=project.assets[clip.assetId],i=asset.skeleton.parents.indexOf(-1)*10;
 if(i<0||asset.previewUnavailable||asset.animation?.dataPath&&!asset.poseData&&!asset.animation?.samples)throw Error('动作根节点或姿态数据不可用，请等待预览加载');
 const pose=sampleActor(project,clip,frame),q=new Quaternion().fromArray(pose,i+3).normalize();
 const heading=new Vector3(0,0,1).applyQuaternion(q);
 return {position:new Vector3().fromArray(pose,i),yaw:Math.atan2(heading.x,heading.z)};
}
export function previousAction(track,clip){
 const ordered=[track,...(track.clips||[])].sort((a,b)=>a.start-b.start);
 return ordered[ordered.indexOf(clip)-1];
}
export function alignSeam(project,track,clip,mode='both'){
 const prev=previousAction(track,clip);
 if(!prev)throw Error('请选中同一角色的第二段或后续动作');
 const target=rootAt(project,prev,prev.end),start=rootAt(project,clip,clip.start);
 if(mode!=='position'){
  const delta=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),target.yaw-start.yaw);
  shiftActorTransform(clip,'rotation',delta.multiply(new Quaternion(...(clip.rotation||[0,0,0,1]))).normalize().toArray());
 }
 // The authored root may start away from its rotation pivot, e.g. after a trim.
 const correction=(mode==='yaw'?start:target).position.clone().sub(rootAt(project,clip,clip.start).position);
 shiftActorTransform(clip,'offset',new Vector3(...(clip.offset||[0,0,0])).add(correction).toArray());
}
export function alignTrack(project,track){
 const sorted=[track,...(track.clips||[])].sort((a,b)=>a.start-b.start);
 for(let i=1;i<sorted.length;i++){
  const clip=sorted[i];
  alignSeam(project,track,clip);
 }
}
