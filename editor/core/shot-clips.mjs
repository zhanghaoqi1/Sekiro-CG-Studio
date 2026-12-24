// Retain the original curve, including context outside the visible range.
// Cloning instead of cutting the key arrays keeps splines and Euler turns exact.
const fields=kind=>kind==='camera'?['position','rotation','rotationEuler','fovH']:['focus','blur'];
export function shiftShotBody(body,delta,kind=null){
 if(!delta)return;
 const shift=keys=>{for(const k of keys||[]){
  k.frame+=delta;
  if(k.frame<0)k.contextOnly=true;else delete k.contextOnly;
  if(!Number.isInteger(k.frame))k.fractionalTiming=true;
 }};
 for(const channel of kind?fields(kind):Object.keys(body.keys||{}))shift(body.keys?.[channel]);
 if(body.path&&kind!=='focus'){
  const path=body.path;
  path.start+=delta;path.end+=delta;shift(path.progress);
  if(path.start<0)path.contextOnly=true;else delete path.contextOnly;
 }
 if(!kind&&body.nativeDof?.segments)for(const segment of body.nativeDof.segments){segment.start+=delta;segment.end+=delta}
}
export function resizeShotEntry(entry,start,duration,edge){
 if(edge==='move')shiftShotBody(entry.camera||entry,start-entry.start);
 entry.start=start;entry.end=start+duration;
}
export function splitShotClip(c,{kind,clipId},frame){
 if(!['camera','focus'].includes(kind))throw Error('请选择镜头或焦点词条');
 const cam=c.camera,isCamera=kind==='camera',list=isCamera?'clips':'focusClips';
 const span=isCamera?'baseCameraRange':'baseFocusRange',items=cam[list]||[];
 const index=clipId?items.findIndex(x=>x.id===clipId):-1;
 if(clipId?index<0:cam[isCamera?'baseClipEnabled':'baseFocusClipEnabled']===false)throw Error('没有可分割的词条');
 const left=clipId?items[index]:cam[span]||{start:0,end:c.duration};
 if(!Number.isSafeInteger(frame)||frame<=left.start||frame>=left.end)throw Error('请将播放头放在所选词条的起点与终点之间');
 let right;
 if(clipId)right=structuredClone(left);
 else{
  const keys=Object.fromEntries(fields(kind).filter(k=>cam.keys?.[k]).map(k=>[k,structuredClone(cam.keys[k])]));
  if(isCamera){
   const {position,rotation,fovH,path,focus}=cam;
   right={baseSegment:true,camera:structuredClone({position,rotation,fovH,path,focus,keys,lookPolicy:'destination'})};
  }else{
   const {focus,focusTarget,blur,previewRevision,previewDofMode}=cam;
   right=structuredClone({baseSegment:true,focus,focusTarget,blur,keys,previewRevision,previewDofMode});
  }
  cam[span]=left;
 }
 right.id=crypto.randomUUID();right.start=frame;right.end=left.end;right.split=true;
 left.end=frame;
 items.splice(index+1,0,right);cam[list]=items;
 return {kind,clipId:right.id};
}
