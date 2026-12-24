import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newProject,validateProject,serializeProject,History,cloneCut} from '../editor/core/project.mjs';
import {cueTracks,ensureCueTracks,addCueTrack,assignCueTrack,cueTrackRows,eventCueTrack} from '../editor/core/cue-tracks.mjs';
import {copyClip,pasteClip} from '../editor/core/clip-transfer.mjs';
import {copyTimelineGroup,pasteTimelineGroup,shiftTimelineGroup,deleteTimelineGroup} from '../editor/core/clip-group.mjs';
import {cueCrossings} from '../editor/core/evaluate.mjs';
const cue=(id,start=10,duration=12,kind='sound')=>({id,kind,start,duration,label:id,owner:null,resourceId:123,soundType:1,slot:7,dummy:-1,native:{timeline:4,disposition:2}});
test('legacy defaults migrate idempotently without touching native fields or dropping simultaneous cues',()=>{
 const p=newProject(),c=p.cuts[0];delete c.eventTracks;c.events=[cue('one'),cue('two'),cue('fx',10,12,'fx')];const original=structuredClone(c.events);
 const rows=cueTrackRows(c);assert.equal(c.eventTracks,undefined);assert.equal(rows.length,2);assert.equal(rows[0].laneCount,2);
 ensureCueTracks(c);const normalized=structuredClone(c);ensureCueTracks(c);assert.deepEqual(c,normalized);
 c.events.forEach((e,i)=>{const {trackId,...nativeEvent}=e;assert.equal(trackId,`cue-default-${e.kind}`);assert.deepEqual(nativeEvent,original[i])});
 assert.deepEqual(cueCrossings(c,9,10).map(e=>e.id),['one','two','fx']);assert.equal(validateProject(p),true);
});
test('overlap packing is deterministic, uses half-open endpoints and on-screen minimum widths',()=>{
 const c={events:[cue('late',20,3),cue('first',10,10),cue('overlap',10,2),cue('endpoint',12,1)]};
 assert.deepEqual(cueTrackRows(c)[0].events.map(x=>[x.event.id,x.lane]),[['first',0],['overlap',1],['endpoint',1],['late',0]]);
 const tiny={events:[cue('a',0,1),cue('b',2,1),cue('c',4,1)]};assert.equal(cueTrackRows(tiny)[0].laneCount,1);assert.equal(cueTrackRows(tiny,{minimumFrames:5})[0].laneCount,3);
 assert.deepEqual(tiny.events.map(e=>e.duration),[1,1,1]);
});
test('same-kind moves and named tracks survive history, JSON and cut duplication with native payload intact',()=>{
 const p=newProject(),c=p.cuts[0];c.events=[cue('a'),cue('b')];const h=new History(p);let track;
 h.edit(p=>{const c=p.cuts[0];track=addCueTrack(c,'sound','环境声');assignCueTrack(c,'b',track.id)});
 const saved=JSON.parse(serializeProject(h.value));assert.equal(eventCueTrack(saved.cuts[0],saved.cuts[0].events[1]).name,'环境声');assert.equal(cueTrackRows(saved.cuts[0])[0].laneCount,1);
 const duplicate=cloneCut(saved,c.id);assert.equal(duplicate.events[1].trackId,track.id);assert.notEqual(duplicate.events[1].id,'b');assert.equal(validateProject(saved),true);
 h.undo();assert.equal(h.value.cuts[0].events[1].trackId,undefined);h.redo();assert.equal(h.value.cuts[0].events[1].trackId,track.id);
 assert.deepEqual(h.value.cuts[0].events[1].native,c.events[1].native);assert.equal(h.value.cuts[0].events[1].slot,7);
});
test('dangling/cross-kind/duplicate tracks reject atomically and permit legacy missing trackId',()=>{
 const p=newProject(),c=p.cuts[0];c.events=[cue('a')];const fx=addCueTrack(c,'fx'),before=structuredClone(c);
 assert.throws(()=>assignCueTrack(c,'a',fx.id),/同类型/);assert.deepEqual(c,before);
 for(const id of ['missing',fx.id,42,'']){const q=structuredClone(p);q.cuts[0].events[0].trackId=id;assert.throws(()=>validateProject(q),/显示轨道/)}
 const q=structuredClone(p);q.cuts[0].eventTracks.push({...fx});assert.throws(()=>validateProject(q),/重复/);
 const r=structuredClone(p);r.cuts[0].eventTracks[0].kind='fx';assert.throws(()=>validateProject(r),/默认轨道/);
});
test('cross-project paste retains track identity/name, keeps same-name distinct tracks distinct',()=>{
 const p=newProject(),c=p.cuts[0],track=addCueTrack(c,'sound','对白');c.events=[{...cue('a'),trackId:track.id}];
 const payload=copyClip(p,c.id,{kind:'event',id:'a'}),q=newProject(),d=q.cuts[0];addCueTrack(d,'sound','对白');
 pasteClip(q,d.id,payload,{frame:10});pasteClip(q,d.id,payload,{frame:10});
 assert.equal(cueTracks(q.cuts[0],'sound').filter(t=>t.name==='对白').length,2);assert.equal(q.cuts[0].events.length,2);assert.ok(q.cuts[0].events.every(e=>e.trackId===track.id&&e.slot===7&&e.native.detached));
 const bad=structuredClone(payload);bad.data.track.kind='fx';const unchanged=structuredClone(q);assert.throws(()=>pasteClip(q,d.id,bad));assert.deepEqual(q,unchanged);
});
test('batch paste remaps colliding IDs once and preserves resize/multiselection/delete semantics',()=>{
 const p=newProject(),c=p.cuts[0],track=addCueTrack(c,'sound','源声');c.events=[{...cue('a'),trackId:track.id},{...cue('b'),trackId:track.id}];
 const payload=copyTimelineGroup(p,c.id,c.events.map(e=>({kind:'event',id:e.id}))),q=newProject(),d=q.cuts[0];d.eventTracks.push({...track,name:'目标不同轨道'});
 const result=pasteTimelineGroup(q,d.id,payload,{frame:20}),events=q.cuts[0].events;
 assert.equal(events[0].trackId,events[1].trackId);assert.notEqual(events[0].trackId,track.id);assert.equal(eventCueTrack(q.cuts[0],events[0]).name,'源声');
 const selections=result.results.map(r=>({kind:'event',id:r.id}));shiftTimelineGroup(q,d.id,selections,4);assert.ok(q.cuts[0].events.every(e=>e.start===24));
 const h=new History(q);h.edit(p=>deleteTimelineGroup(p,d.id,selections));assert.equal(h.value.cuts[0].events.length,0);h.undo();assert.equal(h.value.cuts[0].events.length,2);
});
test('old clipboard without track metadata safely defaults instead of carrying a foreign dangling ID',()=>{
 const p=newProject(),c=p.cuts[0];c.events=[cue('a')];const payload=copyClip(p,c.id,{kind:'event',id:'a'});delete payload.data.track;payload.data.event.trackId='foreign';const q=newProject();pasteClip(q,q.cuts[0].id,payload);assert.equal(q.cuts[0].events[0].trackId,'cue-default-sound');
});
