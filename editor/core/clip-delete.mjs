import {resolveActorClip} from './action-retiming.mjs';
import {evaluateCamera} from './evaluate.mjs';

const fail=()=>{throw Error('选中的词条已不存在，请重新选择')};
const actorSelection=(id,b)=>b?{kind:'actor',id,clipId:b.id||'primary'}:{kind:'actor',id};
function laneSelection(camera,kind){
 const clips=camera[kind==='camera'?'clips':'focusClips']||[];
 if(clips.length)return {kind,clipId:clips[0].id};
 return camera[kind==='camera'?'baseClipEnabled':'baseFocusClipEnabled']===false?null:{kind};
}
/** Mutates a History draft. Resolve and evaluate before changing anything so stale
 * selections never create a partial edit. Timing and project dependencies stay intact. */
export function deleteTimelineClip(project,cutId,selection,{frame=0}={}){
 const cut=project.cuts.find(c=>c.id===cutId);
 if(!cut||!selection||!Number.isFinite(frame)||frame<0)fail();
 const kind=selection.kind;
 let replacement;
 if(kind==='actor'){
  const binding=cut.actors[selection.id];if(!binding)fail();
  const clips=binding.clips||[];
  const target=selection.clipId===undefined?resolveActorClip(binding,frame):selection.clipId==='primary'?binding:[binding,...clips].find(b=>b.id===selection.clipId);
  if(!target)fail();
  if(target===binding){
   const remaining=[...clips].sort((a,b)=>a.start-b.start);
   if(remaining.length){const [first,...rest]=remaining;const promoted={...first};for(const key of ["modelMasks","nativeModelMasks","autoSeam"])if(binding[key])promoted[key]=binding[key];delete promoted.clips;if(rest.length)promoted.clips=rest;cut.actors[selection.id]=promoted}
   else delete cut.actors[selection.id];
  }else binding.clips=clips.filter(b=>b!==target);
  replacement=actorSelection(selection.id,cut.actors[selection.id]);
 }else if(kind==='camera'||kind==='focus'){
  const camera=cut.camera;if(!camera)fail();
  const array=kind==='camera'?'clips':'focusClips';
  if(selection.clipId!==undefined&&selection.clipId!==null){
   const clips=camera[array]||[],index=clips.findIndex(x=>x.id===selection.clipId);if(index<0)fail();
   camera[array]=clips.filter((_,i)=>i!==index);replacement=laneSelection(camera,kind);
  }else{
   const flag=kind==='camera'?'baseClipEnabled':'baseFocusClipEnabled';if(camera[flag]===false)fail();
   // Sample only the lane being deleted, never its currently active overlay.
   const fixed=evaluateCamera({camera:{...camera,clips:[],focusClips:[]}},frame);
   const fields=kind==='camera'?['position','rotation','fovH']:['focus','blur'];
   const values=Object.fromEntries(fields.map(key=>[key,structuredClone(fixed[key])]));
   const keys={...(camera.keys||{})};for(const key of fields)delete keys[key];
   if(kind==='camera')delete keys.rotationEuler;
   Object.assign(camera,values,{keys,[flag]:false});
   if(kind==='camera')delete camera.path;else camera.focusTarget=null;
   replacement=null;
  }
 }else if(kind==='event'){
  const index=cut.events.findIndex(e=>e.id===selection.id);if(index<0)fail();
  cut.events.splice(index,1);replacement=null;
 }else fail();
 return {selection:replacement,kind,deleted:true};
}
