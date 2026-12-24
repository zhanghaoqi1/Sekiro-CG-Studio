import {evaluateCamera,rotateVector,quaternionMultiply} from './evaluate.mjs';
import {quaternionFromEuler} from './rotation-curves.mjs';

export function validateMotionFX(list){
 if(list===undefined)return;
 if(!Array.isArray(list))throw Error('镜头效果列表无效');
 const ids=new Set();
 for(const e of list){
  if(!e||typeof e.id!=='string'||!e.id||ids.has(e.id)||!['shake','sway'].includes(e.kind)||typeof e.enabled!=='boolean')throw Error('镜头效果类型或标识无效');
  ids.add(e.id);
  if(!Number.isSafeInteger(e.start)||!Number.isSafeInteger(e.end)||e.start<0||e.end-e.start<2)throw Error('结束帧至少比起始帧大 2 帧，以保留平滑进出');
  if(!Number.isFinite(e.strength)||e.strength<0||e.strength>100||!Number.isFinite(e.speed)||e.speed<0.1||e.speed>3||!Number.isInteger(e.seed)||!['ease','hit'].includes(e.envelope))throw Error('强度范围 0–100，速度范围 0.1–3');
 }
}
const ease=x=>x*x*(3-2*x);
function wave(axis,t,seed){
 const phase=seed*0.391+axis*2.37;
 return .52*Math.sin(t+phase)+.31*Math.sin(.647*t+phase*2.22)+.17*Math.sin(1.377*t+phase*.52);
}
// Local axes. Only the rendered pose changes; curve editing always reads the base pose.
export function renderedCamera(c,frame,fps=30){
 const base=evaluateCamera(c,frame);
 let pose=base;
 for(const e of c.camera.motionFX||[]){
  if(!e.enabled||!e.strength||frame<=e.start||frame>=e.end)continue;
  const k=frame-e.start,len=e.end-e.start,hit=e.envelope==='hit',shake=e.kind==='shake';
  const edge=Math.min(len/2,fps*(shake?.12:.7));
  const env=hit?ease(Math.min(1,k))*Math.pow(1-k/len,1.65):ease(Math.min(1,k/edge,(len-k)/edge));
  const time=k/fps*Math.PI*2*Math.min(fps*.31,(shake?6.4:.36)*e.speed);
  const gain=env*e.strength/100;
  const sample=(axis,limit)=>limit*gain*wave(axis,time,e.seed);
  const q=quaternionFromEuler([sample(0,shake?2:.65),sample(1,shake?1.6:.92),sample(2,shake?1.25:.52)]);
  const delta=rotateVector([sample(3,shake?.043:.028),sample(4,shake?.055:.021),sample(5,shake?.022:.013)],pose.rotation);
  pose={...pose,position:pose.position.map((v,i)=>v+delta[i]),rotation:quaternionMultiply(pose.rotation,q)};
 }
 return pose;
}
