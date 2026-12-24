// Display-only cue organization. Native slot/type/provenance never depend on these IDs.
const kinds=['sound','fx'];
const label=kind=>kind==='sound'?'声音':'特效';
const defaultTrack=kind=>({id:`cue-default-${kind}`,name:label(kind),kind});
const validKind=kind=>{if(!kinds.includes(kind))throw Error('声音 / 特效显示轨道类型无效')};
export function cueTracks(cut,kind){
 if(kind!==undefined)validKind(kind);
 const tracks=[...(cut.eventTracks||[])];
 for(const k of kinds)if(!tracks.some(t=>t.id===defaultTrack(k).id))tracks.push(defaultTrack(k));
 return kind?tracks.filter(t=>t.kind===kind):tracks;
}
export function eventCueTrack(cut,event){return cueTracks(cut,event.kind).find(t=>t.id===(event.trackId||defaultTrack(event.kind).id))}
export function ensureCueTracks(cut){
 validateCueTracks(cut);cut.eventTracks=cueTracks(cut);
 for(const event of cut.events||[])if(kinds.includes(event.kind)&&!event.trackId)event.trackId=defaultTrack(event.kind).id;
 return cut.eventTracks;
}
export function addCueTrack(cut,kind,name){
 validKind(kind);ensureCueTracks(cut);
 const track={id:crypto.randomUUID(),kind,name:name?.trim()||`${label(kind)} ${cueTracks(cut,kind).length+1}`};
 cut.eventTracks.push(track);return track;
}
export function assignCueTrack(cut,eventId,trackId){
 const event=cut.events.find(e=>e.id===eventId),track=cueTracks(cut).find(t=>t.id===trackId);
 if(!event||!track||event.kind!==track.kind)throw Error('只能移动到同类型声音 / 特效显示轨道');
 ensureCueTracks(cut);event.trackId=track.id;return event;
}
export function validateCueTrackDescriptor(track,kind){
 if(!track||typeof track!=='object'||Array.isArray(track)||typeof track.id!=='string'||!track.id.trim()||typeof track.name!=='string'||!track.name.trim()||!kinds.includes(track.kind)||(kind!==undefined&&track.kind!==kind))throw Error('声音 / 特效显示轨道无效');
 if(kinds.some(k=>track.id===defaultTrack(k).id&&track.kind!==k))throw Error('声音 / 特效默认轨道类型无效');
}
export function validateCueTracks(cut){
 if(cut.eventTracks!==undefined&&!Array.isArray(cut.eventTracks))throw Error('声音 / 特效显示轨道列表无效');
 const ids=new Set();
 for(const track of cut.eventTracks||[]){validateCueTrackDescriptor(track);if(ids.has(track.id))throw Error('声音 / 特效显示轨道 ID 重复');ids.add(track.id)}
 for(const event of cut.events||[])if(event.trackId!==undefined){if(typeof event.trackId!=='string'||!event.trackId||!kinds.includes(event.kind)||!eventCueTrack(cut,event))throw Error('声音 / 特效词条引用了不存在或不同类型的显示轨道')}
 return true;
}
// Stable interval packing includes minimum on-screen clip width, so single-frame
// cues remain individually clickable even when the timeline is zoomed out.
export function cueTrackRows(cut,{minimumFrames=1}={}){
 if(!Number.isFinite(minimumFrames)||minimumFrames<=0)throw Error('显示轨道最小宽度无效');
 return cueTracks(cut).map(track=>{
  const ends=[],events=(cut.events||[]).filter(e=>e.kind===track.kind&&(e.trackId||defaultTrack(e.kind).id)===track.id)
   .map((event,index)=>({event,index})).sort((a,b)=>a.event.start-b.event.start||a.index-b.index).map(({event})=>{
    let lane=ends.findIndex(end=>end<=event.start);if(lane<0)lane=ends.length;
    ends[lane]=event.start+Math.max(event.duration,minimumFrames);return {event,lane};
   });
  return {...track,events,laneCount:Math.max(1,ends.length)};
 });
}
// Preserve identity across cuts/projects. Resolve an ID collision without ever
// coalescing distinct tracks just because their human-readable names match.
export function importCueTrack(cut,descriptor,kind){
 validKind(kind);ensureCueTracks(cut);
 if(!descriptor)return cueTracks(cut,kind)[0];
 validateCueTrackDescriptor(descriptor,kind);
 const match=cut.eventTracks.find(t=>t.id===descriptor.id);
 if(match?.kind===kind&&match.name===descriptor.name)return match;
 const track={...structuredClone(descriptor),id:match?crypto.randomUUID():descriptor.id};
 cut.eventTracks.push(track);return track;
}
