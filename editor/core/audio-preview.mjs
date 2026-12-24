function stale(e){
 const d=e.audioDependency;
 return d && ((d.sourceId!=null && d.sourceId!==e.resourceId)||(d.sourceSoundType!=null && d.sourceSoundType!==(e.soundType??1)));
}
export function refreshSoundDependencies(project,before){
 for(const cut of project.cuts){
  const old=before.cuts.find(c=>c.id===cut.id);
  for(const e of cut.events||[]){
   if(e.kind!=='sound')continue;
   const prev=old?.events.find(x=>x.id===e.id);
   if(stale(e)||(prev&&(prev.soundBank||'')!==(e.soundBank||''))){
    delete e.audioDependency;
    e.previewVariant=1;
   }
  }
 }
}
// Preview context is separate from native MQB fields; never rewrite cue IDs.
export function audioPreviewRequest(project,cut,event){
 const actor=project.actors.find(a=>a.id===event.owner),character=actor?.resourceName?.match(/^c\d{4}/)?.[0]||'';
 return {command:'previewAudio',soundType:event.soundType,id:event.resourceId,character,map:project.map||'',bankHint:event.soundBank||'',variant:(event.previewVariant||1)-1,...(event.audioDependency&&!stale(event)?{audioDependency:structuredClone(event.audioDependency)}:{})};
}
export const audioPreviewKey=request=>JSON.stringify(request);
export function cachedAudioPreview(cache,key,load){
 if(!cache.has(key)){const pending=Promise.resolve().then(load);cache.set(key,pending);pending.catch(()=>{if(cache.get(key)===pending)cache.delete(key)})}
 return cache.get(key);
}
