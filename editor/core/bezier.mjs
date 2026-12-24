// Segment controls use normalized time and absolute value offsets from each endpoint.
// Thus equal endpoints can form arches and key value moves preserve manual tangents.
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const value=(k,a)=>Array.isArray(k.value)?k.value[a]:k.value;
export const curveMode=(key,axis)=>key.curveModes?.[axis]||key.mode||'linear';
export const tangentMode=(key,axis)=>key.tangentModes?.[axis]||'free';
const sorted=keys=>[...keys].sort((a,b)=>a.frame-b.frame);
function controls(a,b,axis){
 const diff=value(b,axis)-value(a,axis),legacy=a.control||[1/3,1/3,2/3,2/3];
 const raw=a.bezier?.[axis]||[legacy[0],legacy[1]*diff,legacy[2],(legacy[3]-1)*diff];
 if(!Array.isArray(raw)||raw.length!==4||!raw.every(Number.isFinite))return [1/3,diff/3,2/3,-diff/3];
 const x1=clamp(raw[0],0,1),x2=clamp(raw[2],x1,1);
 return [x1,raw[1],x2,raw[3]];
}
function write(a,b,axis,c){a.bezier={...a.bezier,[axis]:c.map(v=>v===0?0:v)};a.curveModes={...a.curveModes,[axis]:'bezier'}}
const cubic=(u,a,b,c,d)=>((1-u)**3*a+3*(1-u)**2*u*b+3*(1-u)*u*u*c+u**3*d);
export function evaluateBezierSegment(a,b,axis,t){
 const c=controls(a,b,axis);let lo=0,hi=1;
 for(let n=0;n<35;n++){const u=(lo+hi)/2;if(cubic(u,0,c[0],c[2],1)<t)lo=u;else hi=u}
 return cubic((lo+hi)/2,value(a,axis),value(a,axis)+c[1],value(b,axis)+c[3],value(b,axis));
}
export function setCurveInterpolation(keys,frames,axis,mode){
 const result=structuredClone(keys),list=sorted(result),selection=new Set(frames);
 if(!['linear','hold','smooth','bezier'].includes(mode))return result;
 for(let i=0;i<list.length;i++)if(selection.has(list[i].frame)){
  const a=list[i];if(mode==='bezier'&&list[i+1])write(a,list[i+1],axis,controls(a,list[i+1],axis));
  a.curveModes={...a.curveModes,[axis]:mode};
 }
 return result;
}
export function curveHandles(keys,frame,axis){
 const list=sorted(keys),i=list.findIndex(k=>k.frame===frame);if(i<0)return [];
 const key=list[i],v=value(key,axis),out=[];
 if(i>0&&curveMode(list[i-1],axis)==='bezier'){const a=list[i-1],c=controls(a,key,axis);out.push({side:'in',frame:a.frame+(key.frame-a.frame)*c[2],value:v+c[3]})}
 if(list[i+1]&&curveMode(key,axis)==='bezier'){const b=list[i+1],c=controls(key,b,axis);out.push({side:'out',frame:key.frame+(b.frame-key.frame)*c[0],value:v+c[1]})}
 return out;
}
export function curveFitValues(keys,axis){return [...keys.map(k=>value(k,axis)),...keys.flatMap(k=>curveHandles(keys,k.frame,axis).map(h=>h.value))]}
function slopeAt(list,i,axis,clamped){
 const k=list[i],a=list[i-1],b=list[i+1];
 const left=a?(value(k,axis)-value(a,axis))/(k.frame-a.frame):null,right=b?(value(b,axis)-value(k,axis))/(b.frame-k.frame):null;
 if(left===null)return right||0;if(right===null)return left||0;
 if(clamped){if(left*right<=0)return 0;const dt0=k.frame-a.frame,dt1=b.frame-k.frame,w1=2*dt1+dt0,w2=dt1+2*dt0;return (w1+w2)/(w1/left+w2/right)}
 return (value(b,axis)-value(a,axis))/(b.frame-a.frame);
}
function applySlope(list,i,axis,side,slope){
 const key=list[i],a=side==='in'?list[i-1]:key,b=side==='in'?key:list[i+1];if(!a||!b)return;
 const c=controls(a,b,axis),dt=b.frame-a.frame;
 if(side==='in')c[3]=slope*(c[2]-1)*dt;else c[1]=slope*c[0]*dt;
 if(tangentMode(key,axis)==='clamped'){const low=Math.min(value(a,axis),value(b,axis)),high=Math.max(value(a,axis),value(b,axis));if(side==='in')c[3]=clamp(value(b,axis)+c[3],low,high)-value(b,axis);else c[1]=clamp(value(a,axis)+c[1],low,high)-value(a,axis)}
 write(a,b,axis,c);
}
export function recalculateAutoTangents(keys,axis){
 const result=structuredClone(keys),list=sorted(result);
 for(let i=0;i<list.length;i++){
  const mode=tangentMode(list[i],axis);if(!['auto','clamped','horizontal'].includes(mode))continue;
  const slope=mode==='horizontal'?0:slopeAt(list,i,axis,mode==='clamped');
  // Recalculation only updates existing Bezier sides; mode changes create those explicitly.
  if(i>0&&curveMode(list[i-1],axis)==='bezier')applySlope(list,i,axis,'in',slope);
  if(list[i+1]&&curveMode(list[i],axis)==='bezier')applySlope(list,i,axis,'out',slope);
 }
 return result;
}
export function setCurveTangents(keys,frames,axis,mode){
 let result=structuredClone(keys);const list=sorted(result),selection=new Set(frames);
 if(!['free','aligned','horizontal','auto','clamped'].includes(mode))return result;
 for(let i=0;i<list.length;i++)if(selection.has(list[i].frame)){
  const k=list[i];k.tangentModes={...k.tangentModes,[axis]:mode};
  if(i>0)write(list[i-1],k,axis,controls(list[i-1],k,axis));
  if(list[i+1])write(k,list[i+1],axis,controls(k,list[i+1],axis));
  if(mode==='aligned'){const h=curveHandles(list,k.frame,axis).find(h=>h.side==='out')||curveHandles(list,k.frame,axis)[0];const slope=h&&h.frame!==k.frame?(h.value-value(k,axis))/(h.frame-k.frame):0;applySlope(list,i,axis,'in',slope);applySlope(list,i,axis,'out',slope)}
 }
 return recalculateAutoTangents(result,axis);
}
export function editCurveHandle(keys,frame,axis,side,handleFrame,handleValue){
 if(![handleFrame,handleValue].every(Number.isFinite)||!['in','out'].includes(side))return structuredClone(keys);
 const result=structuredClone(keys),list=sorted(result),i=list.findIndex(k=>k.frame===frame);if(i<0)return result;
 const key=list[i],a=side==='in'?list[i-1]:key,b=side==='in'?key:list[i+1];if(!a||!b)return result;
 const c=controls(a,b,axis),dt=b.frame-a.frame;if(dt<=0)return result;
 c[0]=Math.min(c[0],.99999);c[2]=Math.max(c[2],.00001);
 const mode=tangentMode(key,axis),x=clamp((handleFrame-a.frame)/dt,side==='in'?Math.max(c[0],.00001):.00001,side==='in'?.99999:Math.min(c[2],.99999));
 if(side==='in'){c[2]=x;c[3]=handleValue-value(key,axis)}else{c[0]=x;c[1]=handleValue-value(key,axis)}
 write(a,b,axis,c);key.tangentModes={...key.tangentModes,[axis]:mode==='aligned'?'aligned':'free'};
 if(mode==='aligned'){const actualFrame=a.frame+x*dt,slope=(handleValue-value(key,axis))/(actualFrame-key.frame);applySlope(list,i,axis,side==='in'?'out':'in',slope)}
 return result;
}
export function setCurveSlope(keys,frame,axis,side,slope){
 if(!Number.isFinite(slope))return structuredClone(keys);
 let result=setCurveTangents(keys,[frame],axis,tangentMode(keys.find(k=>k.frame===frame)||{},axis));
 const key=result.find(k=>k.frame===frame),h=curveHandles(result,frame,axis).find(h=>h.side===side);
 if(!key||!h)return result;
 return editCurveHandle(result,frame,axis,side,h.frame,value(key,axis)+slope*(h.frame-frame));
}
