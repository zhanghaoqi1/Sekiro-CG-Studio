import {sampleCurveKeys} from './interpolation.mjs';
import {quaternionMultiply,rotateVector} from './evaluate.mjs';
import {quaternionFromEuler} from './rotation-curves.mjs';

const add=(a,b)=>a.map((n,i)=>n+b[i]),sub=(a,b)=>a.map((n,i)=>n-b[i]);
// Every rendered/exported project frame is exact, including independently eased
// XYZ curves and Euler rotations. Retain original fractional/context frames too.
// Mixing independently eased axes cannot in general be represented by just
// rotating their control points. Sample these channels, leaving source assets alone.
function samples(keys,duration,fn){const frames=new Set(Array.from({length:duration+1},(_,i)=>i));for(const k of keys||[])frames.add(k.frame);return [...frames].sort((a,b)=>a-b).map(frame=>({frame,value:fn(frame),mode:'linear',...(!Number.isInteger(frame)?{fractionalTiming:true}:{}),...(frame<0?{contextOnly:true}:{})}))}
export function transformScene(project,{cutId,selection=[],scope='cut',pivot=[0,0,0],delta=[0,0,0],rotation=[0,0,0,1]}){
 for(const [v,n] of [[pivot,3],[delta,3],[rotation,4]])if(!Array.isArray(v)||v.length!==n||!v.every(Number.isFinite))throw Error('场景变换数值无效');
 const norm=Math.hypot(...rotation);if(norm<1e-12)throw Error('场景旋转四元数无效');
 const q=rotation.map(n=>n/norm),rotating=Math.abs(q[3])<1-1e-12,chosen=new Set(selection),point=v=>add(add(rotateVector(sub(v,pivot),q),pivot),delta);
 const result={...project,cuts:project.cuts.map(c=>scope==='all'||c.id===cutId?structuredClone(c):c)};
 for(const cut of result.cuts){if(scope!=='all'&&cut.id!==cutId)continue;
  const vectorTrack=(owner,name,fallback,convert)=>{const old=owner.keys?.[name],base=owner[name]||fallback;owner.keys||={};owner[name]=convert(base);if(old?.length){if(rotating)owner.keys[name]=samples(old,cut.duration,f=>convert(sampleCurveKeys(old,f,base)));else owner.keys[name]=old.map(k=>({...k,value:convert(k.value)}))}};
  const camera=(cam,full)=>{if(!cam)return;if(full){vectorTrack(cam,'position',[0,0,0],point);if(cam.path)for(const p of cam.path.points){p.position=point(p.position);p.in=rotateVector(p.in,q);p.out=rotateVector(p.out,q)}if(rotating){const e=cam.keys?.rotationEuler,r=cam.keys?.rotation,base=cam.rotation||[0,0,0,1];cam.keys||={};cam.rotation=quaternionMultiply(q,base);if(e?.length){cam.keys.rotation=samples(e,cut.duration,f=>quaternionMultiply(q,quaternionFromEuler(sampleCurveKeys(e,f,[0,0,0]))));delete cam.keys.rotationEuler}else if(r?.length)cam.keys.rotation=r.map(k=>({...k,value:quaternionMultiply(q,k.value)}))}}
   if(chosen.has('focus'))vectorTrack(cam,'focus',[0,0,0],point);
  };
  camera(cut.camera,chosen.has('camera'));for(const c of cut.camera.clips||[])camera(c.camera,chosen.has('camera'));if(chosen.has('focus'))for(const c of cut.camera.focusClips||[])camera(c,false);
  for(const id of chosen){const binding=cut.actors[id];if(!binding)continue;for(const b of [binding,...(binding.clips||[])]){const asset=project.assets[b.assetId],root=(asset.sampleRig||asset.skeleton).parents.indexOf(-1),data=asset.poseData||asset.animation?.samples,origin=data?Array.from(data.slice(root*10,root*10+3)):asset.skeleton.referencePose[root].slice(0,3);vectorTrack(b,'offset',[0,0,0],v=>sub(point(add(origin,v)),origin));if(rotating){b.rotation=quaternionMultiply(q,b.rotation||[0,0,0,1]);if(b.keys?.rotation)b.keys.rotation=b.keys.rotation.map(k=>({...k,value:quaternionMultiply(q,k.value)}))}}}
 }
 return result;
}
