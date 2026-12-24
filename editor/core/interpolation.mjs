import {curveMode,evaluateBezierSegment} from './bezier.mjs';
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
export function quaternionSlerp(a,b,t){let dot=a.reduce((s,v,i)=>s+v*b[i],0),q=b.slice();if(dot<0){dot=-dot;q=q.map(v=>-v)}let result;if(dot>.9995)result=a.map((v,i)=>v+(q[i]-v)*t);else{const theta=Math.acos(clamp(dot,-1,1)),s=Math.sin(theta);result=a.map((v,i)=>(v*Math.sin((1-t)*theta)+q[i]*Math.sin(t*theta))/s)}const norm=Math.hypot(...result);return norm>1e-12?result.map(v=>v/norm):[0,0,0,1]}
export function sampleCurveKeys(keys,frame,fallback=0,quaternion=false,prepared){
 if(!keys?.length)return fallback;let sorted=prepared||[...keys].sort((a,b)=>a.frame-b.frame);
 if(frame<=sorted[0].frame)return structuredClone(sorted[0].value);if(frame>=sorted.at(-1).frame)return structuredClone(sorted.at(-1).value);

 let low=1,high=sorted.length-1;while(low<high){const middle=(low+high)>>>1;if(sorted[middle].frame<frame)low=middle+1;else high=middle}const i=low;const a=sorted[i-1],b=sorted[i],time=(frame-a.frame)/(b.frame-a.frame);
 const progress=mode=>mode==='hold'?0:mode==='smooth'?time*time*(3-2*time):time;
 if(quaternion){let t=progress(a.mode);if(a.mode==='bezier')t=evaluateBezierSegment({...a,value:0,bezier:undefined},{...b,value:1},0,time);return quaternionSlerp(a.value,b.value,t)}
 const component=axis=>{const mode=curveMode(a,axis),v=Array.isArray(a.value)?a.value[axis]:a.value,z=Array.isArray(b.value)?b.value[axis]:b.value;return mode==='bezier'?evaluateBezierSegment(a,b,axis,time):v+(z-v)*progress(mode)};
 return Array.isArray(a.value)?a.value.map((_,axis)=>component(axis)):component(0);
}
