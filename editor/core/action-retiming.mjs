import {curveHandles} from './bezier.mjs';
import {sampleCurveKeys} from './interpolation.mjs';
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const mode=k=>k.curveModes?.[0]||k.interp||k.mode||'linear';
const normalize=k=>({...k,mode:mode(k)==='step'?'hold':mode(k)});
// Later clips crossfade against the running pose. A shorter inset returns to
// the underlying motion. In gaps, hold the clip which finished last.
// A split inside a crossfade must preserve its original blend envelope.
// Adjacent pieces form one logical layer until moved apart or trimmed.
export function actionChains(binding){
 const chains=[];
 for(const clip of [binding,...(binding.clips||[])].sort((a,b)=>a.start-b.start)){
  const prev=clip.splitGroup&&chains.find(x=>x.group===clip.splitGroup&&x.end===clip.start);
  if(prev){prev.parts.push(clip);prev.end=clip.end}
  else chains.push({group:clip.splitGroup,start:clip.start,end:clip.end,parts:[clip]});
 }
 return chains;
}
export function actionLayers(binding,frame,limit=Infinity){
 if(!binding)return [];
 if(!binding.clips?.length)return binding.start>=limit?[]:[{clip:binding,weight:1}];
 const sorted=actionChains(binding).filter(x=>x.start<limit);if(!sorted.length)return [];
 let until=-Infinity,held=sorted[0],layers=[];
 for(const clip of sorted){
  if(clip.start>frame)break;
  if(clip.end>=frame){
   let t=1;
   if(layers.length&&until>clip.start){
    const span=clip.end-clip.start;
    t=clip.end<until?2*Math.min(frame-clip.start,clip.end-frame)/span:(frame-clip.start)/(until-clip.start);
    t=clamp(t,0,1);
   }
   if(t===1)layers=[];
   if(t>0)layers.push({clip,weight:t*t*(3-2*t)});
  }
  if(clip.end>=until){until=clip.end;held=clip}
 }
 return (layers.length?layers:[{clip:held,weight:1}]).map(({clip,weight})=>({
  weight,clip:clip.parts.findLast(part=>part.start<=frame&&part.start<limit)||clip.parts[0]
 }));
}
export function resolveActorClip(binding,frame,limit=Infinity){
 return actionLayers(binding,frame,limit).at(-1)?.clip;
}
// Only the active motion decides visibility. A later clip can bring the actor back.
export function actionVisible(project,clip,frame){
 if(!clip||clip.visible===false)return false;
 if(!clip.hideAfter||clip.loop)return true;
 if(frame>=clip.end)return false;
 const anim=project.assets[clip.assetId]?.animation;
 if(!anim?.frames||frame<=clip.start)return true;
 return actorSourceFrame(clip,frame,anim.fps||project.fps,project.fps)<=anim.frames-1+1e-5;
}
export function validateActorRetiming(binding,duration){
 if(!Number.isFinite(binding.speed)||binding.speed<0)throw Error('动作速度必须是非负有限数值');
 if(binding.speedKeys!==undefined&&!Array.isArray(binding.speedKeys))throw Error('动作速度关键帧必须是数组');
 const frames=new Set();
 for(const k of binding.speedKeys||[]){
  if(!Number.isFinite(k.frame)||(k.frame<0&&!k.contextOnly)||frames.has(k.frame))throw Error('动作速度关键帧时间无效或重复');
  frames.add(k.frame);
  if(!Number.isFinite(k.value)||k.value<0)throw Error('动作速度关键帧必须是非负有限数值');
  if(!['linear','hold','step','smooth','bezier'].includes(mode(k)))throw Error('动作速度插值类型无效');
  const controls=[...(k.control?[k.control]:[]),...Object.values(k.bezier||{})];
  if(controls.some(c=>!Array.isArray(c)||c.length!==4||!c.every(Number.isFinite)))throw Error('动作速度贝塞尔控制点无效');
 }
 for(const clip of binding.clips||[])validateActorRetiming(clip,duration);
 return true;
}
const polynomial=(c,u)=>c.reduceRight((v,x)=>v*u+x,0);
const cubic=(a,b,c,d)=>[a,3*(b-a),3*(a-2*b+c),-a+3*b-3*c+d];
// Find all sign changes of the cubic using derivative extrema. This also isolates
// negative overshoot for exact integration of max(speed,0), without frame stepping.
function positiveIntervals(y){
 const points=[0,1],A=3*y[3],B=2*y[2],C=y[1];
 if(Math.abs(A)<1e-14){if(Math.abs(B)>1e-14){const r=-C/B;if(r>0&&r<1)points.push(r)}}
 else{const d=B*B-4*A*C;if(d>=0)for(const r of [(-B-Math.sqrt(d))/(2*A),(-B+Math.sqrt(d))/(2*A)])if(r>0&&r<1)points.push(r)}
 points.sort((a,b)=>a-b);const roots=[];
 for(let i=1;i<points.length;i++){let a=points[i-1],b=points[i];if(polynomial(y,a)*polynomial(y,b)<0){for(let n=0;n<55;n++){const mid=(a+b)/2;if(polynomial(y,a)*polynomial(y,mid)<=0)b=mid;else a=mid}roots.push((a+b)/2)}}
 const cuts=[0,...roots,1];return cuts.slice(1).map((b,i)=>[cuts[i],b]).filter(([a,b])=>polynomial(y,(a+b)/2)>0);
}
function segment(a,b){
 const kind=mode(a),v=a.value,z=b.value;
 let x=[0,1,0,0],y=kind==='hold'||kind==='step'?[v,0,0,0]:kind==='smooth'?[v,0,3*(z-v),-2*(z-v)]:[v,z-v,0,0];
 if(kind==='bezier'){
  const h=curveHandles([normalize(a),normalize(b)],a.frame,0)[0],incoming=curveHandles([normalize(a),normalize(b)],b.frame,0)[0],dt=b.frame-a.frame;
  x=cubic(0,(h.frame-a.frame)/dt,(incoming.frame-a.frame)/dt,1);y=cubic(v,h.value,incoming.value,z);
 }
 const product=Array(6).fill(0);for(let i=0;i<4;i++)for(let j=1;j<4;j++)product[i+j-1]+=y[i]*j*x[j];
 const integral=[0,...product.map((c,i)=>c/(i+1))],intervals=positiveIntervals(y);
 const area=t=>{let u=t;if(kind==='bezier'&&t>0&&t<1){let low=0,high=1;for(let n=0;n<45;n++){const mid=(low+high)/2;if(polynomial(x,mid)<t)low=mid;else high=mid}u=(low+high)/2}let result=0;for(const [a,b]of intervals){const end=Math.min(b,u);if(end>a)result+=polynomial(integral,end)-polynomial(integral,a)}return Math.max(0,result)*(b.frame-a.frame)};
 return {area,total:area(1)};
}
const cache=new WeakMap();
function prepare(keys){
 const signature=JSON.stringify(keys),old=cache.get(keys);if(old?.signature===signature)return old;
 const sorted=keys.map(normalize).sort((a,b)=>a.frame-b.frame),segments=[],prefix=[0];
 for(let i=1;i<sorted.length;i++){const s=segment(sorted[i-1],sorted[i]);segments.push(s);prefix.push(prefix.at(-1)+s.total)}
 const at=frame=>{if(frame<=sorted[0].frame)return (frame-sorted[0].frame)*Math.max(0,sorted[0].value);let lo=0,hi=sorted.length-1;while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(sorted[mid].frame<=frame)lo=mid;else hi=mid-1}if(lo===sorted.length-1)return prefix[lo]+(frame-sorted[lo].frame)*Math.max(0,sorted[lo].value);return prefix[lo]+segments[lo].area((frame-sorted[lo].frame)/(sorted[lo+1].frame-sorted[lo].frame))};
 const result={signature,at,sorted};cache.set(keys,result);return result;
}
export function actorSpeedAt(binding,frame){return Math.max(0,binding.speedKeys?.length?sampleCurveKeys(prepare(binding.speedKeys).sorted,frame):binding.speed)}
// Unwrapped source time; the shared actor evaluator applies source looping/clamp.
export function actorSourceFrame(binding,frame,sourceFPS,projectFPS){
 const end=clamp(frame,binding.start,binding.end);
 const prepared=binding.speedKeys?.length?prepare(binding.speedKeys):null;
 const elapsed=prepared?prepared.at(end)-prepared.at(binding.start):(end-binding.start)*Math.max(0,binding.speed);
 const rate=Math.abs(sourceFPS-projectFPS)<.0001?1:sourceFPS/projectFPS;
 return binding.sourceStart+elapsed*rate;
}

export function shiftActionKeys(binding,delta){
 for(const keys of [...Object.values(binding.keys||{}),binding.speedKeys||[]]){
  for(const k of keys){
   k.frame+=delta;
   if(k.frame<0)k.contextOnly=true;
   else if(k.contextOnly)delete k.contextOnly;
  }
 }
}
export function sourceTrimPlan(binding,delta,duration,animation,projectFPS){
 const {start,end,sourceStart}=binding;
 const sourceFPS=animation?.fps||projectFPS;
 const max=animation?.frames&&!binding.loop?Math.max(sourceStart,animation.frames-1):Infinity;
 const rate=Math.abs(sourceFPS-projectFPS)<.0001?1:sourceFPS/projectFPS;
 const prepared=binding.speedKeys?.length?prepare(binding.speedKeys):null;
 const at=d=>sourceStart+rate*(prepared?prepared.at(start+d)-prepared.at(start):d*binding.speed);
 let steps=clamp(Math.round(delta),Math.ceil(-start),Math.max(0,Math.floor(end-start-1)));
 if(steps<0&&sourceStart===0)steps=0;
 const sign=Math.sign(steps);
 let lo=0,hi=Math.abs(steps);
 while(lo<hi){
  const mid=Math.ceil((lo+hi)/2),value=at(mid*sign);
  if(value>=-1e-7&&value<=max+1e-7)lo=mid;else hi=mid-1;
 }
 steps=lo*sign;
 return {start:start+steps,end,sourceStart:clamp(at(steps),0,max),steps};
}
export function trimActionSource(binding,plan){
 binding.start=plan.start;
 binding.sourceStart=plan.sourceStart;
 binding.end=plan.end;
}
