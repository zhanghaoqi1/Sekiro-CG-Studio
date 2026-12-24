import {Euler,Quaternion,Matrix4} from 'three';
import {sampleCurveKeys} from './interpolation.mjs';
const DEG=180/Math.PI,RAD=Math.PI/180,cache=new WeakMap();
const vector=(v,n)=>Array.isArray(v)&&v.length===n&&v.every(Number.isFinite);
function normalized(q){if(!vector(q,4)||Math.hypot(...q)<1e-12)throw Error('Invalid rotation quaternion / 四元数无效');return new Quaternion(...q).normalize()}
export function quaternionFromEuler(degrees){
 if(!vector(degrees,3))throw Error('Invalid Euler degrees / 欧拉角无效');
 return new Quaternion().setFromEuler(new Euler(...degrees.map(v=>v*RAD),'YXZ')).normalize().toArray();
}
const nearest=(v,reference)=>v+360*Math.round((reference-v)/360);
// YXZ has two equivalent branches. Choose the nearest complete branch, rather
// than unwrapping individual canonical angles (which jumps at pitch +/-90).
export function eulerFromQuaternionContinuous(q,previous){
 const m=new Matrix4().makeRotationFromQuaternion(normalized(q)).elements;
 const sx=Math.max(-1,Math.min(1,-m[9])),x=Math.asin(sx)*DEG;
 let canonical;
 if(Math.abs(sx)<1-1e-12)canonical=[x,Math.atan2(m[8],m[10])*DEG,Math.atan2(m[1],m[5])*DEG];
 else {
  const d=Math.atan2(-m[2],m[0])*DEG;
  if(vector(previous,3)){
   const sign=sx>0?1:-1,relation=nearest(d,previous[1]-sign*previous[2]);
   const y=(previous[1]+sign*previous[2]+relation)/2,z=sign*(y-relation);
   return [nearest(x,previous[0]),y,z];
  }
  canonical=[x,d,0];
 }
 if(!vector(previous,3))return canonical;
 const branches=[canonical,[180-canonical[0],canonical[1]+180,canonical[2]+180]].map(v=>v.map((n,i)=>nearest(n,previous[i])));
 const distance=v=>v.reduce((sum,n,i)=>sum+(n-previous[i])**2,0);
 return distance(branches[0])<=distance(branches[1])?branches[0]:branches[1];
}
function cameraFor(cut){
 if(!Number.isSafeInteger(cut?.duration)||cut.duration<1||cut.duration>100000)throw Error('Invalid cut duration / 分镜时长无效');
 if(!cut.camera||typeof cut.camera!=='object'||Array.isArray(cut.camera))throw Error('Invalid camera / 摄像机无效');
 if(cut.camera.keys!=null&&(typeof cut.camera.keys!=='object'||Array.isArray(cut.camera.keys)))throw Error('Invalid camera keys');
 return cut.camera;
}
export function validateRotationEuler(keys,duration=Infinity){
 if(!Array.isArray(keys)||!keys.length)throw Error('Euler track requires keys / 旋转曲线不能为空');
 const frames=new Set();
 for(const key of keys){
  if((!Number.isFinite(key?.frame)||(!Number.isSafeInteger(key.frame)&&!key.fractionalTiming))||(key.frame<0&&!key.contextOnly)||key.frame>duration||frames.has(key.frame)||!vector(key.value,3))throw Error('Invalid Euler rotation key / 旋转关键帧无效');
  frames.add(key.frame);
  if(key.mode!=null&&!['linear','hold','smooth','bezier'].includes(key.mode))throw Error('Invalid rotation interpolation');
  for(const mode of Object.values(key.curveModes||{}))if(!['linear','hold','smooth','bezier'].includes(mode))throw Error('Invalid rotation interpolation');
  for(const control of Object.values(key.bezier||{}))if(!vector(control,4))throw Error('Invalid rotation Bezier control');
 }
 return true;
}
function activeQuaternion(camera,frame,prepared){return camera.keys?.rotationEuler?.length?quaternionFromEuler(sampleCurveKeys(camera.keys.rotationEuler,frame,[0,0,0],false,prepared)):sampleCurveKeys(camera.keys?.rotation,frame,camera.rotation||[0,0,0,1],true,prepared)}
// Returned arrays are detached. Merely opening/inspecting a curve never adds a
// project track, normalizes source quaternions, or changes source metadata.
export function rotationCurveKeys(cut,sampleRotation){
 const camera=cameraFor(cut);
 if(camera.keys?.rotationEuler?.length)return structuredClone(camera.keys.rotationEuler);
 const signature=JSON.stringify([cut.duration,camera.rotation,camera.keys?.rotation]);
 const hit=!sampleRotation&&cache.get(camera);if(hit?.signature===signature)return structuredClone(hit.keys);
 let previous;const keys=[],prepared=[...(camera.keys?.rotation||[])].sort((a,b)=>a.frame-b.frame),sources=new Map(prepared.map(k=>[k.frame,k]));
 for(let frame=0;frame<=cut.duration;frame++){
  const sample=sampleRotation?sampleRotation(frame):activeQuaternion(camera,frame,prepared);
  const value=eulerFromQuaternionContinuous(sample.rotation||sample,previous);previous=value;
  const source=sources.get(frame);
  // A sampled representation is linear; quaternion easing is already reflected
  // in the integer samples. Native metadata remains with the original source.
  keys.push({frame,value,mode:'linear',...(source?.native?{native:structuredClone(source.native)}:{})});
 }
 if(!sampleRotation)cache.set(camera,{signature,keys});return structuredClone(keys);
}
export function commitRotationCurve(cut,keys){
 const camera=cameraFor(cut);validateRotationEuler(keys);
 const next=structuredClone(keys).sort((a,b)=>a.frame-b.frame);
 camera.keys={...camera.keys,rotationEuler:next};cache.delete(camera);return next;
}
function upsert(keys,frame,value,mode){
 const prior=keys?.find(k=>k.frame===frame);return [...(keys||[]).filter(k=>k.frame!==frame),prior?{...structuredClone(prior),value:structuredClone(value)}:{frame,value:structuredClone(value),mode}].sort((a,b)=>a.frame-b.frame);
}
export function setCameraRotation(camera,frame,q,mode='linear'){
 if(!Number.isSafeInteger(frame)||frame<0)throw Error('Invalid camera rotation frame');
 const rotation=normalized(q).toArray(),keys=camera.keys||{};
 let euler;
 if(keys.rotationEuler?.length){
  validateRotationEuler(keys.rotationEuler);
  const previous=sampleCurveKeys(keys.rotationEuler,frame,[0,0,0]);
  euler=upsert(keys.rotationEuler,frame,eulerFromQuaternionContinuous(rotation,previous),mode);
 }
 const next={...keys,rotation:upsert(keys.rotation,frame,rotation,mode)};
 if(euler)next.rotationEuler=euler;
 camera.keys=next;cache.delete(camera);return rotation;
}
// Explicitly retire the active Euler source before a quaternion range helper.
// Stage all samples first, so invalid data cannot leave a half-retired track.
export function bakeRotationEuler(cut,sampleRotation){
 const camera=cameraFor(cut);if(!camera.keys?.rotationEuler?.length)return false;
 validateRotationEuler(camera.keys.rotationEuler);
 const samples=[],prepared=[...camera.keys.rotationEuler].sort((a,b)=>a.frame-b.frame);
 for(let frame=0;frame<=cut.duration;frame++){
  const sample=sampleRotation?sampleRotation(frame):activeQuaternion(camera,frame,prepared);
  samples.push({frame,value:normalized(sample.rotation||sample).toArray(),mode:'linear'});
 }
 const next={...camera.keys,rotation:samples};delete next.rotationEuler;camera.keys=next;cache.delete(camera);return true;
}

