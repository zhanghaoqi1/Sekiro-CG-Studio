import {bindRig,rigOrder} from './rig-transfer.mjs';
import {transplantCameraDof} from './gparam-transfer.mjs';
import {eventCueTrack,importCueTrack,validateCueTrackDescriptor} from './cue-tracks.mjs';
import {validateProject} from './project.mjs';
import {validateNativeDof} from './native-dof.mjs';
import {validateActorRetiming,actorSourceFrame} from './action-retiming.mjs';
import {sampleCurveKeys} from './interpolation.mjs';
import {canonicalBone} from './kinematics.mjs';
const uid=()=>crypto.randomUUID();
const clone=x=>structuredClone(x);
const fail=s=>{throw Error(s)};
const records=b=>[b,...(b?.clips||[])].filter(Boolean);
export function compatibleClipSkeleton(a,b){return !!a&&!!b&&a.names.length===b.names.length&&a.names.every((n,i)=>canonicalBone(n)===canonicalBone(b.names[i])&&a.parents[i]===b.parents[i]&&a.referencePose[i].every((v,j)=>a.parents[i]<0&&j<3||Math.abs(v-b.referencePose[i][j])<1e-4))}
function cleanAsset(a){const x=clone(a);if(x.poseData&&!x.animation?.dataPath){x.animation={...x.animation,samples:Array.from(x.poseData)}}delete x.poseData;delete x.meshData;delete x.nativeBytes;return x}
function requireActor(payload,p,c,id){if(!id||payload.actors.some(a=>a.id===id))return;const a=p.actors.find(a=>a.id===id);if(!a)fail('词条绑定角色不存在');const b=c.actors[id];payload.actors.push({...clone(a),clipboardBinding:b?clone(b):null});for(const assetId of new Set([a.assetId,...records(b).map(x=>x.assetId)].filter(Boolean))){if(!p.assets[assetId])fail('词条动作资源缺失');payload.assets[assetId]=cleanAsset(p.assets[assetId])}}
export function copyClip(p,cutId,selection){
 const c=p.cuts.find(c=>c.id===cutId);if(!c)fail('分镜不存在');const out={version:1,kind:selection.kind,fps:p.fps,source:{map:p.map,cgId:p.cgId},data:{},assets:{},actors:[]};
 if(selection.kind==='actor'){
  const binding=c.actors[selection.id],b=selection.clipId&&selection.clipId!=='primary'?records(binding).find(b=>b.id===selection.clipId):binding;if(!b)fail('请选择动作词条');
  out.data={actorId:selection.id,binding:clone({...b,clips:undefined})};requireActor(out,p,c,selection.id);out.assets[b.assetId]=cleanAsset(p.assets[b.assetId]);
 }else if(selection.kind==='camera'||selection.kind==='focus'){
  if(!selection.clipId&&c.camera[selection.kind==='camera'?'baseClipEnabled':'baseFocusClipEnabled']===false)fail('该轨道没有可复制的词条，请先选择一个词条');const collection=selection.kind==='camera'?c.camera.clips:c.camera.focusClips,clip=selection.clipId?collection?.find(b=>b.id===selection.clipId):null;
  if(selection.clipId&&!clip)fail('选中的镜头或焦点词条不存在');
  const camera=clone(clip?.camera||clip||c.camera);delete camera.clips;delete camera.focusClips;delete camera.id;delete camera.start;delete camera.end;
  const range=clip||c.camera[selection.kind==='camera'?'baseCameraRange':'baseFocusRange'];
  delete camera.baseCameraRange;delete camera.baseFocusRange;
  out.data={camera:range?retimeCamera(camera,1,-range.start):camera,duration:range?range.end-range.start:c.duration,originFrame:range?.start||0};requireActor(out,p,c,camera.focusTarget?.actorId);
  if((camera.nativeDof?.mode==='override'||camera.nativeDof?.mode==='inherit'&&!!camera.nativeDof.values))out.data.nativeDof=clone(p.nativeDof);
 }else if(selection.kind==='event'){
  const e=c.events.find(e=>e.id===selection.id);if(!e)fail('请选择声音或特效词条');out.kind=e.kind;out.data={event:clone(e),originFrame:e.start,track:clone(eventCueTrack(c,e))};
  // Legacy imports keep the event identity in their immutable import baseline.
  // Only that baseline can attach missing provenance; copied foreign indices cannot.
  if(e.native&&!e.native.template&&p.native?.baseline){
   const baseline=JSON.parse(p.native.baseline),origin=baseline.cuts?.find(x=>x.id===c.id),original=origin?.events?.find(x=>x.id===e.id);
   const mqb=p.native.metadata?.files?.find(f=>/\.mqb$/i.test(f.name));
   if(mqb&&original?.native&&JSON.stringify(original.native)===JSON.stringify(e.native))out.data.event.native.template={dataPath:mqb.path,cutIndex:origin.nativeCutIndex??0,timeline:e.native.timeline,disposition:e.native.disposition};
  }
  requireActor(out,p,c,e.owner);
 }else fail('请选择动作、镜头、焦点、声音或特效词条');
 return out;
}
function timeKeys(keys,ratio,shift=0){return (keys||[]).map(k=>({...clone(k),frame:k.frame*ratio+shift,...(!Number.isInteger(k.frame*ratio+shift)?{fractionalTiming:true}:{}),...(k.frame*ratio+shift<0?{contextOnly:true}:{})})).filter((k,i,a)=>a.findLastIndex(v=>v.frame===k.frame)===i).sort((a,b)=>a.frame-b.frame)}
function retimeBinding(b,ratio,start){const x=clone(b),shift=start-b.start*ratio;x.id=uid();x.start=start;x.end=start+(b.end-b.start)*ratio;delete x.clips;for(const key of Object.keys(x.keys||{}))x.keys[key]=timeKeys(x.keys[key],ratio,shift);if(x.speedKeys)x.speedKeys=timeKeys(x.speedKeys,ratio,shift);return x}
function retimeCamera(camera,ratio,shift=0){const x=clone(camera);if(x.nativeDof?.segments)x.nativeDof.segments=x.nativeDof.segments.map(s=>({...s,start:Math.ceil(s.start*ratio+shift),end:Math.ceil((s.end+1)*ratio+shift)-1}));for(const key of Object.keys(x.keys||{}))x.keys[key]=timeKeys(x.keys[key],ratio,shift);if(x.path){x.path.start=x.path.start*ratio+shift;x.path.end=x.path.end*ratio+shift;if(x.path.start<0)x.path.contextOnly=true;else delete x.path.contextOnly;x.path.progress=timeKeys(x.path.progress,ratio,shift);if(!Number.isInteger(x.path.start)||!Number.isInteger(x.path.end))x.path.fractionalTiming=true}return x}
// A copied dependency follows its camera/cue origin. Expired source actions
// become one endpoint hold; crossing actions keep the exact source-time integral.
function ownerBindings(source,p,assetMap,ratio,shift){
 const mapped=records(source).map(b=>{const next=retimeBinding(b,ratio,b.start*ratio+shift);next.assetId=assetMap.get(b.assetId);return next}).sort((a,b)=>a.start-b.start);
 const sourceFrame=(b,frame)=>actorSourceFrame(b,frame,p.assets[b.assetId]?.animation?.fps||p.fps,p.fps);
 const expired=mapped.filter(b=>b.end<=0),survivors=mapped.filter(b=>b.end>0);
 for(const b of survivors)if(b.start<0){b.sourceStart=sourceFrame(b,0);b.start=0}
 const prior=expired.at(-1);
 if(prior&&(!survivors.length||survivors[0].start>0)){
  const hold={...prior,start:0,end:survivors[0]?.start||1,sourceStart:sourceFrame(prior,prior.end),speed:0,keys:{},offset:sampleCurveKeys(prior.keys?.offset,prior.end,prior.offset),rotation:sampleCurveKeys(prior.keys?.rotation,prior.end,prior.rotation,true)};
  delete hold.speedKeys;survivors.unshift(hold);
 }
 return survivors;
}
function actorFor(p,c,payload,sourceId,map,assetMap,ratio,targetId,dependencyShift){
 if(!sourceId)return null;if(map.has(sourceId))return map.get(sourceId);
 const source=payload.actors.find(a=>a.id===sourceId);if(!source)fail('剪贴板缺少绑定角色');
 const motion=payload.kind==='actor';
 const sourceRig=payload.assets[source.clipboardBinding?.assetId||source.assetId]?.skeleton;
 const rig=a=>p.assets[c.actors[a.id]?.assetId||a.assetId]?.skeleton;
 const sameCharacter=a=>/^c[0-9]{4}(?:_|$)/i.test(source.resourceName)&&a.resourceName.slice(0,5).toLowerCase()===source.resourceName.slice(0,5).toLowerCase();
 const compatible=a=>compatibleClipSkeleton(sourceRig,rig(a))||(motion&&sameCharacter(a)&&!!rigOrder(sourceRig,rig(a)));
 let target=targetId?p.actors.find(a=>a.id===targetId):null;
 if(targetId&&!target)fail('目标角色不存在');
 if(target&&!compatible(target))fail('动作与目标角色骨架不匹配，未粘贴');
 if(!target){
  const used=new Set(map.values());
  const matches=p.actors.filter(a=>!used.has(a.id)&&(a.id===sourceId||a.resourceName===source.resourceName||motion&&sameCharacter(a)));
  const candidates=matches.filter(compatible),local=candidates.filter(a=>c.actors[a.id]);
  const pool=local.length?local:candidates;
  target=pool.find(a=>a.id===sourceId)||pool.find(a=>a.resourceName===source.resourceName);
  if(!target&&motion){
   if(pool.length===1)target=pool[0];
   else if(pool.length>1)fail('存在多个同角色实例，请先选中目标角色或动作轨道，再粘贴');
   else if(matches.some(sameCharacter))fail('同角色骨架无法一一对应，未创建重复实例。可使用「从 CG 导入动作」检查源骨架');
  }
 }
 if(!target){
  target=clone(source);delete target.clipboardBinding;target.id=uid();target.assetId=assetMap.get(source.assetId);if(!target.assetId)fail('剪贴板缺少角色资产');
  const stem=source.resourceName.replace(/_\d{4}$/,'');let index=0;while(p.actors.some(a=>a.resourceName===target.resourceName))target.resourceName=stem+'_'+String(++index).padStart(4,'0');p.actors.push(target);
  if(source.clipboardBinding&&payload.kind!=='actor'){
   const bindings=ownerBindings(source.clipboardBinding,p,assetMap,ratio,dependencyShift);
   const [b,...clips]=bindings;if(clips.length)b.clips=clips;c.actors[target.id]=b;
   checkEnd(Math.max(...bindings.map(x=>x.end)));
  }
 }
 map.set(sourceId,target.id);return target.id;
}
function checkEnd(end){if(!Number.isFinite(end)||end<0||end>Number.MAX_SAFE_INTEGER)fail('词条结束时间无效')}
const object=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const vector=(x,n)=>Array.isArray(x)&&x.length===n&&x.every(Number.isFinite);
function validateKeys(keys){
 if(keys===undefined)return;
 if(!object(keys))fail('剪贴板关键帧轨道无效');
 for(const track of Object.values(keys)){
  if(!Array.isArray(track))fail('剪贴板关键帧必须是数组');
  const frames=new Set();
  for(const k of track){
   if(!object(k)||!Number.isFinite(k.frame)||frames.has(k.frame)||!(Number.isFinite(k.value)||Array.isArray(k.value)&&k.value.length>0&&k.value.every(Number.isFinite)))fail('剪贴板关键帧无效');
   frames.add(k.frame);
   if(k.control!==undefined&&(!vector(k.control,4)))fail('剪贴板贝塞尔控制点无效');
   if(k.bezier!==undefined&&(!object(k.bezier)||Object.values(k.bezier).some(v=>!vector(v,4))))fail('剪贴板贝塞尔控制点无效');
  }
 }
}
function validateBinding(b,assets){
 if(!object(b)||!assets[b.assetId]?.skeleton||!Number.isFinite(b.start)||b.start<0||!Number.isFinite(b.end)||b.end<=b.start||!Number.isFinite(b.sourceStart)||b.sourceStart<0||!vector(b.offset,3)||!vector(b.rotation,4))fail('剪贴板动作片段无效或资产不完整');
 validateKeys(b.keys);validateActorRetiming(b,Infinity);
 if(b.clips!==undefined&&!Array.isArray(b.clips))fail('剪贴板动作片段列表无效');
 for(const clip of b.clips||[])validateBinding(clip,assets);
}
export function validateClipPayload(payload){
 if(payload?.version!==1||!['actor','camera','focus','sound','fx'].includes(payload.kind)||!Number.isFinite(payload.fps)||payload.fps<1||payload.fps>240||!object(payload.assets)||!Array.isArray(payload.actors)||!object(payload.data))fail('剪贴板不包含兼容的 CG 词条');
 if(payload.data.originFrame!==undefined&&(!Number.isFinite(payload.data.originFrame)||payload.data.originFrame<0))fail('剪贴板源时间无效');
 const ids=new Set();
 for(const actor of payload.actors){if(!object(actor)||typeof actor.id!=='string'||ids.has(actor.id)||typeof actor.resourceName!=='string'||!payload.assets[actor.assetId]?.skeleton)fail('剪贴板角色依赖无效');ids.add(actor.id);if(actor.clipboardBinding)validateBinding(actor.clipboardBinding,payload.assets)}
 const owner=id=>{if(id!=null&&!ids.has(id))fail('剪贴板缺少绑定角色')};
 if(payload.kind==='actor'){owner(payload.data.actorId);validateBinding(payload.data.binding,payload.assets);return}
 if(payload.kind==='sound'||payload.kind==='fx'){
  const e=payload.data.event;
  if(!object(e)||e.kind!==payload.kind||!Number.isFinite(e.start)||e.start<0||!Number.isFinite(e.duration)||e.duration<=0)fail('剪贴板声音或特效词条无效');if(payload.data.track!==undefined){validateCueTrackDescriptor(payload.data.track,e.kind);if(e.trackId&&e.trackId!==payload.data.track.id)fail('剪贴板词条与显示轨道不匹配')}owner(e.owner);return;
 }
 const camera=payload.data.camera;
 if(!object(camera)||!Number.isFinite(payload.data.duration)||payload.data.duration<=0||!vector(camera.focus,3)||payload.kind==='camera'&&(!vector(camera.position,3)||!vector(camera.rotation,4)||!Number.isFinite(camera.fovH)||camera.fovH<=0))fail('剪贴板镜头词条无效');
 validateKeys(camera.keys);owner(camera.focusTarget?.actorId);validateNativeDof(camera.nativeDof);
 if((camera.nativeDof?.mode==='override'||camera.nativeDof?.mode==='inherit'&&!!camera.nativeDof.values)){
  const config=payload.data.nativeDof;
  if(!config?.source?.bytesBase64||!Array.isArray(config.profiles)||!config.profiles.some(p=>p.id===camera.nativeDof.profileId))fail('剪贴板缺少原生景深源配置或引用编号');
  validateNativeDof({...camera.nativeDof,mode:'override'});for(const profile of config.profiles)validateNativeDof({mode:'override',profileId:profile.id,values:profile.values});
 }
 if(camera.path){const path=camera.path;if(!Number.isFinite(path.start)||(path.start<0&&!path.contextOnly)||!Number.isFinite(path.end)||path.end<=path.start||!Array.isArray(path.points)||path.points.length<2||path.points.some(p=>!vector(p.position,3)||!vector(p.in,3)||!vector(p.out,3)))fail('剪贴板相机路径无效');validateKeys({progress:path.progress})}
}
export function applyClipPayload(p,cutId,payload,{frame=0,targetActorId=null,context=null,includeLook=false}={}){
 if(payload?.version!==1||!['actor','camera','focus','sound','fx'].includes(payload.kind)||!Number.isFinite(payload.fps)||payload.fps<=0)fail('剪贴板不包含兼容的 CG 词条');
 if(!(context?Number.isFinite(frame):Number.isSafeInteger(frame))||frame<0)fail('粘贴位置必须为非负整数帧');const c=p.cuts.find(c=>c.id===cutId);if(!c)fail('目标分镜不存在');const ratio=p.fps/payload.fps,assetMap=context?.assetMap||new Map(),actors=context?.actors||new Map();
 for(const [id,a]of Object.entries(payload.assets||{})){if(assetMap.has(id))continue;const copy=cleanAsset(a);copy.id=uid();p.assets[copy.id]=copy;assetMap.set(id,copy.id)}
 const origin=payload.data.originFrame??(payload.kind==='sound'||payload.kind==='fx'?payload.data.event.start:0),dependencyShift=frame-origin*ratio;
 const owner=(id,target=null)=>actorFor(p,c,context?.selectedActors?.has(id)?{...payload,kind:'actor'}:payload,id,actors,assetMap,ratio,target||context?.targets?.get(id),dependencyShift);
 if(payload.kind==='actor'){
  const source=payload.data.binding;if(!source||!assetMap.has(source.assetId))fail('剪贴板动作资产不完整');
  const existingIds=new Set(p.actors.map(a=>a.id));
  const actorId=owner(payload.data.actorId,targetActorId),b=retimeBinding(source,ratio,frame);b.assetId=assetMap.get(source.assetId);
  const previous=c.actors[actorId];
  if(existingIds.has(actorId)){
   const dest=p.actors.find(a=>a.id===actorId),rig=p.assets[previous?.assetId||dest.assetId].skeleton;
   let incoming=p.assets[b.assetId];
   if(!compatibleClipSkeleton(incoming.skeleton,rig)){
    // A batch may reuse the same raw animation for two different rigs.
    if(context&&Object.values(c.actors).some(root=>records(root).some(x=>x.assetId===incoming.id))){
     incoming=clone(incoming);b.assetId=incoming.id=uid();p.assets[b.assetId]=incoming;
    }
    bindRig(incoming,rig);
   }
   if(previous){delete b.modelMasks;delete b.nativeModelMasks}
  }
  if(existingIds.has(actorId)&&previous){previous.clips=[...(previous.clips||[]),b].sort((a,b)=>a.start-b.start)}else c.actors[actorId]=b;
  checkEnd(b.end);return {kind:'actor',actorId,clipId:b.id,start:b.start,end:b.end};
 }
 if(payload.kind==='sound'||payload.kind==='fx'){
  const e=clone(payload.data.event);if(!e||e.kind!==payload.kind)fail('剪贴板词条类型无效');e.id=uid();const trackKey=JSON.stringify(payload.data.track||{kind:e.kind}),trackMap=context?(context.cueTracks??=new Map()):new Map();if(!trackMap.has(trackKey))trackMap.set(trackKey,importCueTrack(c,payload.data.track,e.kind).id);e.trackId=trackMap.get(trackKey);if(e.native)e.native.detached=true;e.owner=owner(e.owner);e.start=frame;e.duration=e.duration*ratio;checkEnd(e.start+e.duration);c.events.push(e);return {kind:'event',id:e.id,start:frame};
 }
 const camera=retimeCamera(payload.data.camera,ratio,frame),duration=payload.data.duration*ratio;if(camera.focusTarget){
  const oldId=camera.focusTarget.actorId,source=payload.actors.find(a=>a.id===oldId);
  const id=owner(oldId),actor=p.actors.find(a=>a.id===id);
  const order=rigOrder(payload.assets[source?.clipboardBinding?.assetId||source?.assetId]?.skeleton,p.assets[c.actors[id]?.assetId||actor?.assetId]?.skeleton);
  if(order){const index=order.order.indexOf(camera.focusTarget.boneIndex);if(index>=0)camera.focusTarget.boneIndex=index}
  camera.focusTarget.actorId=id;
 }
 if(payload.kind==='camera'){if(includeLook)transplantCameraDof(p,camera,payload.data.nativeDof);else{delete camera.nativeDof;delete camera.previewRevision;delete camera.previewDofMode;camera.lookPolicy='destination';camera.blur=c.camera.blur||0;if(camera.keys)delete camera.keys.blur;}}
 checkEnd(frame+duration);const id=uid();
 if(payload.kind==='camera')c.camera.clips=[...(c.camera.clips||[]),{id,start:frame,end:frame+duration,camera}];
 else c.camera.focusClips=[...(c.camera.focusClips||[]),{id,start:frame,end:frame+duration,focus:camera.focus,focusTarget:camera.focusTarget,blur:includeLook?camera.blur:0,keys:{focus:camera.keys?.focus||[],blur:includeLook?camera.keys?.blur||[]:[]}}];
 return {kind:payload.kind,clipId:id,start:frame,end:frame+duration};
}
/** Mutate atomically only after complete graph validation; caller wraps in History.edit. */
export function pasteClip(project,cutId,payload,options){validateClipPayload(payload);const draft=clone(project),result=applyClipPayload(draft,cutId,payload,options);validateProject(draft);Object.assign(project,draft);return result}
