// World-space route geometry. Progress is an arc-length fraction, independent of timing keys.
const MAX_POINTS=512,MAX_SAMPLES=16384,STEPS=256;
const MODES=new Set(['auto','free','aligned','linear']);
const cache=new WeakMap();
const vector=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
const add=(a,b)=>a.map((v,i)=>v+b[i]);
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const scale=(a,s)=>a.map(v=>v*s);
const norm=a=>Math.hypot(...a);
const unit=a=>{const n=norm(a);return n>0?scale(a,1/n):[0,0,0]};
const copy=path=>structuredClone(path);
const fail=message=>{throw Error(`Camera path: ${message}`)};
function checkVector(v){if(!vector(v))fail('expected a finite XYZ position')}

export function validateCameraPath(path){
 if(!path||typeof path!=='object')fail('missing definition');
 if(typeof path.enabled!=='boolean')fail('enabled must be boolean');
 if((!Number.isFinite(path.start)||!Number.isFinite(path.end)||(!path.fractionalTiming&&(!Number.isSafeInteger(path.start)||!Number.isSafeInteger(path.end))))||(path.start<0&&!path.contextOnly)||path.end<=path.start)fail('start/end must be safe integer frames with end greater than nonnegative start');
 if(!Array.isArray(path.points)||path.points.length<2||path.points.length>MAX_POINTS)fail(`requires 2–${MAX_POINTS} points`);
 const ids=new Set();
 for(const p of path.points){
  if(!p||typeof p.id!=='string'||!p.id||ids.has(p.id))fail('point IDs must be unique nonempty strings');ids.add(p.id);
  if(!MODES.has(p.mode))fail('invalid point mode');
  checkVector(p.position);checkVector(p.in);checkVector(p.out);
  if(!vector(add(p.position,p.in))||!vector(add(p.position,p.out)))fail('handle exceeds finite coordinates');
 }
 if(!Array.isArray(path.progress)||!path.progress.length||path.progress.length>MAX_SAMPLES)fail('requires a bounded progress key array');
 for(const key of path.progress){
  if(!key||!Number.isFinite(key.frame)||!Number.isFinite(key.value)||key.value<0||key.value>1)fail('progress frames and 0–1 values must be finite');
  if(key.mode!==undefined&&!['smooth','linear','hold','bezier'].includes(key.mode))fail('invalid progress interpolation');
 }
 if(path.orientation!==undefined&&path.orientation!=='existing')fail('unsupported orientation; preserve existing camera rotation');
 return true;
}

// Distance-aware Catmull-like automatic tangents avoid overshoot on uneven straight routes.
function effectivePoints(path){
 return path.points.map((p,i,points)=>{
  const q={...p,position:[...p.position],in:[...p.in],out:[...p.out]};
  const prev=points[Math.max(0,i-1)].position,next=points[Math.min(points.length-1,i+1)].position;
  if(p.mode==='linear'){
   q.in=scale(sub(prev,p.position),1/3);q.out=scale(sub(next,p.position),1/3);
  }else if(p.mode==='auto'){
   const before=i?norm(sub(p.position,prev)):norm(sub(next,p.position));
   const after=i<points.length-1?norm(sub(next,p.position)):before;
   const direction=unit(sub(next,prev));
   q.in=scale(direction,-before/3);q.out=scale(direction,after/3);
  }
  return q;
 });
}
function canonical(path){path.points=effectivePoints(path);validateCameraPath(path);return path}
export function createCameraPath(positions,{start=0,end=1}={}){
 if(!Array.isArray(positions)||positions.length<2||positions.length>MAX_POINTS)fail(`requires 2–${MAX_POINTS} positions`);
 positions.forEach(checkVector);
 const path={enabled:true,start,end,points:positions.map(position=>({id:crypto.randomUUID(),position:[...position],in:[0,0,0],out:[0,0,0],mode:'auto'})),progress:[{frame:start,value:0,mode:'smooth'},{frame:end,value:1,mode:'smooth'}]};
 validateCameraPath(path);return canonical(path);
}
function selected(path,selection){
 const p=path.points.find(p=>p.id===selection?.pointId);
 if(!p||!['position','in','out'].includes(selection?.handle))fail('unknown point or handle');
 return p;
}
export function pathControlPosition(path,selection){
 validateCameraPath(path);selected(path,selection);
 const p=effectivePoints(path).find(p=>p.id===selection.pointId);
 return selection.handle==='position'?[...p.position]:add(p.position,p[selection.handle]);
}
export function movePathControl(path,selection,worldPosition){
 validateCameraPath(path);checkVector(worldPosition);selected(path,selection);
 const result=canonical(copy(path)),p=selected(result,selection),handle=selection.handle;
 if(handle==='position')p.position=[...worldPosition];
 else{
  if(p.mode==='auto'||p.mode==='linear')p.mode='free';
  const other=handle==='in'?'out':'in',length=norm(p[other]);
  p[handle]=sub(worldPosition,p.position);
  if(p.mode==='aligned'&&norm(p[handle])>0)p[other]=scale(unit(p[handle]),-length);
 }
 return canonical(result);
}
export function setPathPointMode(path,id,mode){
 validateCameraPath(path);if(!MODES.has(mode))fail('invalid point mode');
 const result=canonical(copy(path)),p=selected(result,{pointId:id,handle:'position'});
 p.mode=mode;
 if(mode==='aligned'){
  const direction=norm(p.out)>0?unit(p.out):scale(unit(p.in),-1);
  p.in=scale(direction,-norm(p.in));p.out=scale(direction,norm(p.out));
 }
 return canonical(result);
}
export function insertPathPoint(path,afterId,worldPosition){
 validateCameraPath(path);checkVector(worldPosition);
 if(path.points.length>=MAX_POINTS)fail('point limit reached');
 const index=path.points.findIndex(p=>p.id===afterId);if(index<0)fail('unknown insertion point');
 const result=copy(path);result.points.splice(index+1,0,{id:crypto.randomUUID(),position:[...worldPosition],in:[0,0,0],out:[0,0,0],mode:'auto'});
 return canonical(result);
}
export function removePathPoint(path,id){
 validateCameraPath(path);selected(path,{pointId:id,handle:'position'});
 if(path.points.length<=2)fail('at least two points must remain');
 const result=copy(path);result.points=result.points.filter(p=>p.id!==id);return canonical(result);
}

function bezier(c,t){
 // de Casteljau avoids unnecessary coordinate amplification for distant world origins.
 const lerp=(a,b)=>a.map((v,i)=>v*(1-t)+b[i]*t);
 return lerp(lerp(lerp(c[0],c[1]),lerp(c[1],c[2])),lerp(lerp(c[1],c[2]),lerp(c[2],c[3])));
}
function derivative(c,t){
 const a=scale(sub(c[1],c[0]),3*(1-t)*(1-t)),b=scale(sub(c[2],c[1]),6*(1-t)*t),d=scale(sub(c[3],c[2]),3*t*t);
 return add(add(a,b),d);
}
function geometry(path){
 validateCameraPath(path);
 // Signature intentionally reads geometry every time: callers may edit imported objects in place.
 const signature=JSON.stringify(path.points.map(p=>[p.position,p.in,p.out,p.mode]));
 const old=cache.get(path);if(old?.signature===signature)return old;
 const points=effectivePoints(path),segments=[],lookup=[{length:0,segment:0,t:0}];let length=0;
 for(let i=0;i<points.length-1;i++){
  const a=points[i],b=points[i+1],c=[a.position,add(a.position,a.out),add(b.position,b.in),b.position];segments.push(c);
  let previous=c[0];
  for(let j=1;j<=STEPS;j++){
   const t=j/STEPS,current=bezier(c,t);length+=norm(sub(current,previous));
   if(!Number.isFinite(length))fail('route length exceeds finite range');
   lookup.push({length,segment:i,t});previous=current;
  }
 }
 const result={signature,segments,lookup,length};cache.set(path,result);return result;
}
function location(g,progress){
 if(!Number.isFinite(progress))fail('progress must be finite');
 if(progress<=0||g.length===0)return {segment:0,t:0};
 if(progress>=1)return {segment:g.segments.length-1,t:1};
 const target=progress*g.length;let lo=1,hi=g.lookup.length-1;
 while(lo<hi){const mid=(lo+hi)>>1;if(g.lookup[mid].length<target)lo=mid+1;else hi=mid}
 const a=g.lookup[lo-1],b=g.lookup[lo],fraction=b.length>a.length?(target-a.length)/(b.length-a.length):0;
 return {segment:b.segment,t:(a.segment===b.segment?a.t:0)*(1-fraction)+b.t*fraction};
}
export function pathPosition(path,progress){const g=geometry(path),s=location(g,progress);return bezier(g.segments[s.segment],s.t)}
export function pathTangent(path,progress){
 const g=geometry(path),s=location(g,progress),c=g.segments[s.segment];let d=derivative(c,s.t);
 if(norm(d)===0)d=sub(bezier(c,Math.min(1,s.t+1e-4)),bezier(c,Math.max(0,s.t-1e-4)));
 return unit(d);
}
export function pathLength(path){return geometry(path).length}
export function pathPolyline(path,samples=128){
 if(!Number.isInteger(samples)||samples<2||samples>MAX_SAMPLES)fail(`samples must be 2–${MAX_SAMPLES}`);
 const g=geometry(path);
 return Array.from({length:samples},(_,i)=>{const s=location(g,i/(samples-1));return bezier(g.segments[s.segment],s.t)});
}
