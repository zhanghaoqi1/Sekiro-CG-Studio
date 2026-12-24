import {bakeRotationEuler} from './rotation-curves.mjs';
import {evaluateCamera,interpolateKeys,quaternionMultiply} from './evaluate.mjs';

const CAMERA_CHANNELS=['position','rotation','focus','fovH','blur'];
const ACTOR_CHANNELS=['offset','rotation'];
const MAX_FRAMES=100000;
const sizes={position:3,offset:3,rotation:4,focus:3};
function validateValue(value,channel){
 const size=sizes[channel];
 if(size?(!Array.isArray(value)||value.length!==size||!value.every(Number.isFinite)):!Number.isFinite(value))throw Error(`Invalid value for ${channel} / 通道数值无效`);
 if(channel==='rotation'&&Math.hypot(...value)<1e-12)throw Error('Invalid rotation quaternion / 旋转四元数无效');
}
// Restrict each immutable source curve to its neighboring keys. This keeps a
// dense bake O(frames * log(keys)), while reusing the editor's interpolation.
function neighbors(keys,frame){
 if(keys.length<=2)return keys;
 let lo=0,hi=keys.length;
 while(lo<hi){const mid=Math.floor((lo+hi)/2);if(keys[mid].frame<frame)lo=mid+1;else hi=mid}
 if(lo===0)return [keys[0]];
 if(lo===keys.length)return [keys.at(-1)];
 return [keys[lo-1],keys[lo]];
}

/**
 * Mutate only the selected camera or actor transform key arrays, after all
 * validation and sampling succeeds. Wrap in one History.edit for undo/redo.
 * Bounds and step are safe integer frames; both endpoints are included (the end
 * is appended if off-grid). Existing keys retain their value, mode and metadata.
 * New keys always use linear mode; other modes are rejected rather than changing
 * the sampled bake. Actor channels default to offset/rotation, camera to all five.
 * Returns {frames, count, channels}; count includes already-existing frames and
 * is capped at 100000, independent of the number of selected channels.
 */
export function generateRangeKeys(cut,{start,end,step=1,channels,actorId=null,mode='linear'}={}){
 if(!cut||!Number.isSafeInteger(cut.duration)||cut.duration<0)throw Error('Invalid cut duration / 分镜时长无效');
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<start||end>cut.duration)throw Error('Range must be integer frames within 0..duration / 帧范围无效');
 if(!Number.isSafeInteger(step)||step<1)throw Error('Step must be a positive integer / 帧间隔必须为正整数');
 if(mode!=='linear')throw Error('Range bake mode must be linear / 批量采样必须使用线性模式');
 const actor=actorId!==null,allowed=actor?ACTOR_CHANNELS:CAMERA_CHANNELS;
 if(channels===undefined)channels=[...allowed];
 if(!Array.isArray(channels)||!channels.length||channels.some(channel=>!allowed.includes(channel)))throw Error('Invalid range key channels / 关键帧通道无效');
 channels=[...new Set(channels)];
 if(!actor&&channels.includes('rotation')&&cut.camera.keys?.rotationEuler?.length){const copy=structuredClone(cut);bakeRotationEuler(copy);const result=generateRangeKeys(copy,{start,end,step,channels,actorId,mode});cut.camera.keys=copy.camera.keys;return {...result,warnings:['已烘焙旋转角度曲线；可撤销恢复。']}}
 if(!actor&&cut.camera.path?.enabled&&channels.includes('position'))throw Error('机位由三维路径驱动，请使用路径烘焙，或先停用路径。');
 if(actor&&(typeof actorId!=='string'||!Object.hasOwn(cut.actors||{},actorId)))throw Error('Actor binding does not exist / 当前分镜没有此角色');
 const target=actor?cut.actors[actorId]:cut.camera;
 if(!target||typeof target!=='object'||(target.keys!=null&&(typeof target.keys!=='object'||Array.isArray(target.keys))))throw Error('Invalid key target / 关键帧轨道无效');
 const span=end-start,count=Math.floor(span/step)+1+(span%step===0?0:1);
 if(count>MAX_FRAMES)throw Error(`Range exceeds ${MAX_FRAMES} sampled frames / 采样帧数超过上限`);
 const frames=Array.from({length:count},(_,i)=>i===count-1?end:start+i*step);
 const source={...target,keys:{}};
 for(const channel of channels){
  source[channel]=structuredClone(target[channel]??(channel==='blur'?0:channel==='offset'?[0,0,0]:actor&&channel==='rotation'?[0,0,0,1]:undefined));
  const keys=target.keys?.[channel]??[];
  if(!Array.isArray(keys))throw Error(`Invalid keys for ${channel} / 关键帧数组无效`);
  for(const key of keys){
   if(!key||!Number.isFinite(key.frame))throw Error(`Invalid key frame for ${channel}`);
   validateValue(key.value,channel);
  }
  if(!keys.length)validateValue(source[channel],channel);
  source.keys[channel]=structuredClone(keys).sort((a,b)=>a.frame-b.frame);
 }
 const generated=Object.fromEntries(channels.map(channel=>[channel,[]]));
 const existing=Object.fromEntries(channels.map(channel=>[channel,new Set(source.keys[channel].map(key=>key.frame))]));
 for(const frame of frames){
  const keys=Object.fromEntries(channels.map(channel=>[channel,neighbors(source.keys[channel],frame)]));
  const values=actor?null:evaluateCamera({camera:{...source,keys}},frame);
  for(const channel of channels){
   if(existing[channel].has(frame))continue;
   const value=actor?interpolateKeys(keys[channel],frame,source[channel],channel==='rotation'):values[channel];
   validateValue(value,channel);
   generated[channel].push({frame,value:structuredClone(value),mode:'linear'});
  }
 }
 const next={...target.keys};
 for(const channel of channels)next[channel]=[...source.keys[channel],...generated[channel]].sort((a,b)=>a.frame-b.frame);
 target.keys=next;
 return {frames,count,channels};
}

/** Shift an actor's whole-cut transform, including baked keys. The requested
 * value becomes the base transform; all existing keys receive the same world
 * translation or left-multiplied relative rotation. Staged updates preserve key
 * metadata and unrelated channels, and throw before mutation on invalid values.
 */
export function shiftActorTransform(binding,property,value){
 if(!binding||typeof binding!=='object'||!ACTOR_CHANNELS.includes(property))throw Error('Invalid actor transform / 角色变换通道无效');
 if(binding.keys!=null&&(typeof binding.keys!=='object'||Array.isArray(binding.keys)))throw Error('Invalid actor transform keys');
 const before=binding[property]??(property==='offset'?[0,0,0]:[0,0,0,1]);
 validateValue(before,property);validateValue(value,property);
 const source=binding.keys?.[property];
 if(source!==undefined&&!Array.isArray(source))throw Error('Invalid actor transform key array');
 let transform;
 if(property==='offset'){
  const delta=value.map((v,i)=>v-before[i]);
  transform=v=>v.map((n,i)=>n+delta[i]);
 }else{
  const squared=before.reduce((sum,v)=>sum+v*v,0),inverse=before.map((v,i)=>(i===3?v:-v)/squared);
  const delta=quaternionMultiply(value,inverse);
  transform=v=>quaternionMultiply(delta,v);
 }
 const next=source?.map(key=>{
  if(!key||typeof key!=='object')throw Error('Invalid actor transform key');
  validateValue(key.value,property);
  const shifted=transform(key.value);validateValue(shifted,property);
  return {...structuredClone(key),value:shifted};
 });
 binding[property]=structuredClone(value);
 if(next)binding.keys={...binding.keys,[property]:next};
 return binding;
}
