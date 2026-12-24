const channels={camera:['position','rotation','rotationEuler','fovH'],focus:['focus','blur']};
function lane(camera,kind){
 const fields=channels[kind],result={keys:{}};
 for(const key of fields){result[key]=camera[key];result.keys[key]=camera.keys?.[key]}
 if(kind==='camera')result.path=camera.path;else result.focusTarget=camera.focusTarget;
 return JSON.stringify(result);
}
/** Editing an empty base lane creates a new clip. Overlay-only changes leave it empty. */
export function restoreEditedBaseClips(before,after){
 for(const cut of after.cuts){const previous=before.cuts.find(c=>c.id===cut.id)?.camera;
  if(!previous||!cut.camera)continue;
  for(const [kind,flag]of [['camera','baseClipEnabled'],['focus','baseFocusClipEnabled']]){
   if(previous[flag]===false&&cut.camera[flag]===false&&lane(previous,kind)!==lane(cut.camera,kind))cut.camera[flag]=true;
  }
 }
}
