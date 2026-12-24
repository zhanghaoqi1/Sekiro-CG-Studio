import {assertCompatibleSkeleton} from '../animation-library.mjs';
import {actorModels} from './model-binding.mjs';
import {validateSkeleton} from './project.mjs';
import {evaluateActor} from './evaluate.mjs';
import {setCutDuration} from './timeline.mjs';
import {Quaternion,Vector3} from 'three';
const close=(a,b,t=1e-4)=>Math.abs(a-b)<=t;
// HKX durations store floating seconds; a nominal 30 FPS often reads 29.999999.
export function cgMotionFrameSpan(sampleIntervals,projectFPS,sourceFPS){
 const frames=sampleIntervals*projectFPS/sourceFPS;
 return Math.max(1,Math.ceil(frames-Math.max(1,Math.abs(frames))*1e-7));
}
export function cgRigCompatibility(source,target){
 try{validateSkeleton(source);validateSkeleton(target)}catch(e){return {compatible:false,reason:e.message}}
 const names=source.names.map(n=>n.trim().toLowerCase()),targetNames=target.names.map(n=>n.trim().toLowerCase());
 if(new Set(names).size!==names.length||new Set(targetNames).size!==targetNames.length)return {compatible:false,reason:'骨骼名称存在歧义，需要先处理重名骨骼'};
 if(names.length!==targetNames.length)return {compatible:false,reason:'骨骼数量不同，需要动作重定向；可以作为新角色导入'};
 const lookup=new Map(names.map((n,i)=>[n,i])),mapping=targetNames.map(n=>lookup.get(n));
 if(mapping.some(i=>i===undefined))return {compatible:false,reason:'骨骼名称不兼容，需要动作重定向'};
 for(let t=0;t<mapping.length;t++){
  const s=mapping[t],sp=source.parents[s],tp=target.parents[t];
  if((sp<0)!==(tp<0)||(sp>=0&&sp!==mapping[tp]))return {compatible:false,reason:'骨骼父子关系不同，需要动作重定向'};
  const a=source.referencePose[s],b=target.referencePose[t];
  const qa=new Quaternion(...a.slice(3,7)).normalize(),qb=new Quaternion(...b.slice(3,7)).normalize();
  if((sp>=0&&a.slice(0,3).some((v,i)=>!close(v,b[i])))||a.slice(7,10).some((v,i)=>!close(v,b[i+7]))||Math.abs(qa.dot(qb))<1-1e-5)return {compatible:false,reason:'参考姿态或骨骼长度不同，需要动作重定向；不会修改目标骨架'};
 }
 return {compatible:true,mapping,reason:'骨架兼容'};
}
function yaw(q){const v=new Vector3(0,0,1).applyQuaternion(new Quaternion(...q).normalize());return Math.hypot(v.x,v.z)<1e-8?0:Math.atan2(v.x,v.z)}
function validateAsset(asset){
 validateSkeleton(asset?.skeleton);const a=asset.animation,data=asset.poseData||a?.samples,n=asset.skeleton.names.length;
 if(asset.previewUnavailable||!Number.isSafeInteger(a?.frames)||a.frames<1||!Number.isFinite(a.fps)||a.fps<=0||a.fps>1000||!data||data.length!==a.frames*n*10||!Array.from(data.slice(0,n*10)).every(Number.isFinite))throw Error('CG 动作未解码或采样数据无效');
 return data;
}
/** One transaction: caller wraps in History.edit. Other cuts and target rig stay intact. */
export function applyCGMotion(project,cutId,asset,{targetActorId=null,startFrame=0,placement='align',extendCut=false,append=false}={}){
 const cut=project.cuts.find(c=>c.id===cutId);if(!cut)throw Error('目标分镜不存在');
 if(!Number.isSafeInteger(startFrame)||startFrame<0||startFrame>100000)throw Error('起播帧应在 0–100000 之间');
 if(!['align','source'].includes(placement))throw Error('未知的动作位置处理方式');
 const data=validateAsset(asset),root=asset.skeleton.parents.indexOf(-1),sourcePosition=Array.from(data.slice(root*10,root*10+3)),sourceRotation=Array.from(data.slice(root*10+3,root*10+7));
 const originalDuration=cut.duration;
 const duration=cgMotionFrameSpan(asset.animation.frames-1,project.fps,asset.animation.fps),requestedEnd=startFrame+duration;
 if(!Number.isSafeInteger(requestedEnd)||requestedEnd>100000)throw Error('导入后的动作超过 100000 帧，请缩短源动作区间');
 let actor=targetActorId?project.actors.find(a=>a.id===targetActorId):null;
 if(targetActorId&&!actor)throw Error('目标角色不存在');
 let targetAsset,targetPosition=[...project.anchor],targetRotation=[0,0,0,1];
 if(actor){
  const binding=cut.actors[actor.id];if(!binding)throw Error('目标角色不在当前分镜中');targetAsset=project.assets[binding.assetId];const check=cgRigCompatibility(asset.skeleton,targetAsset.skeleton);
  if(!check.compatible)throw Error(check.reason);if(check.mapping.some((s,i)=>s!==i))throw Error('动作尚未对齐目标骨骼顺序，请重新从 CG 导入动作');
  const pose=evaluateActor(project,{...cut,duration:Infinity},actor,startFrame),targetRoot=targetAsset.skeleton.parents.indexOf(-1);targetPosition=Array.from(pose.slice(targetRoot*10,targetRoot*10+3));targetRotation=Array.from(pose.slice(targetRoot*10+3,targetRoot*10+7));
 }
 const sourceId=asset.id,id=crypto.randomUUID();
 const sameCharacter=project.actors.find(a=>(project.assets[a.assetId]?.character||a.resourceName.slice(0,5))===asset.character),modelActor=actor||sameCharacter;
 const imported={...asset,id,animation:{...asset.animation},skeleton:structuredClone(targetAsset?.skeleton||asset.skeleton),meshes:modelActor?actorModels(project,modelActor):(asset.meshes||[]),importSourceAssetId:sourceId};
 let rotation=[0,0,0,1],offset=[0,0,0];
 if(placement==='align'){rotation=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),yaw(targetRotation)-yaw(sourceRotation)).toArray();offset=targetPosition.map((v,i)=>v-sourcePosition[i])}
 if(!actor){const stem=/^c\d{4}/i.exec(asset.character||asset.sourceRole||'')?.[0]||'c1000';let suffix=0,name;do{name=stem+'_'+String(suffix++).padStart(4,'0')}while(project.actors.some(a=>a.resourceName===name));actor={id:crypto.randomUUID(),assetId:id,resourceName:name,label:asset.sourceRole||name,modelMasks:null}}
 const end=requestedEnd,binding={assetId:id,start:startFrame,end,sourceStart:0,speed:1,loop:false,offset,rotation,visible:true,keys:{}};
 // All source/target checks and placement evaluation above complete before writes.
 if(extendCut&&requestedEnd>cut.duration){
  setCutDuration(cut,requestedEnd);
 }
 project.assets[id]=imported;if(!targetActorId)project.actors.push(actor);
 const old=cut.actors[actor.id];
 if(append&&old){
  binding.id=crypto.randomUUID();(old.clips??=[]).push(binding);
 }else{
  for(const key of ['nativeModelMasks','modelMasks'])if(old?.[key])binding[key]=old[key];
  cut.actors[actor.id]=binding;
 }
 return {actorId:actor.id,clipId:binding.id,assetId:id,end,duration,extended:cut.duration>originalDuration,hasModel:!!imported.meshes.length};
}

// Reuse a decoded library entry; align its first root to the evaluated actor,
// without changing its local skeleton or the duration of the shot.
export function addAction(project,cutId,actorId,assetId,start){
 const cut=project.cuts.find(c=>c.id===cutId),actor=project.actors.find(a=>a.id===actorId);
 const track=cut?.actors[actorId],asset=project.assets[assetId];
 if(!track||!actor)throw Error('角色不在当前分镜');
 if(!Number.isSafeInteger(start)||start<0)throw Error('请把播放头放在分镜结束前');
 const data=validateAsset(asset),sk=asset.skeleton,base=project.assets[track.assetId].skeleton;
 assertCompatibleSkeleton(base,sk);
 const pose=evaluateActor(project,{...cut,duration:Infinity},actor,start),at=sk.parents.indexOf(-1)*10,raw=(asset.sampleRig||sk).parents.indexOf(-1)*10;
 const rotation=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),yaw(pose.slice(at+3,at+7))-yaw(data.slice(raw+3,raw+7))).toArray();
 const offset=Array.from(pose.slice(at,at+3),(x,i)=>x-data[raw+i]);
 const end=start+cgMotionFrameSpan(asset.animation.frames-1,project.fps,asset.animation.fps);
 const clip={id:crypto.randomUUID(),assetId,start,end,sourceStart:0,speed:1,loop:false,offset,rotation,visible:true,keys:{}};
 (track.clips??=[]).push(clip);
 return clip;
}
