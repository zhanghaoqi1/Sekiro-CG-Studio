import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newProject,addActor,History,validateProject} from '../editor/core/project.mjs';
import {deleteTimelineClip} from '../editor/core/clip-delete.mjs';
function fixture(){
 const p=newProject();p.assets.r={id:'r',skeleton:{names:['root'],parents:[-1],referencePose:[[0,0,0,0,0,0,1,1,1,1]]}};
 const a=addActor(p,'r','c1000_0000'),c=p.cuts[0],b=c.actors[a.id];b.end=30;b.native={original:true};
 b.clips=[{...structuredClone(b),id:'later',start:70,end:90},{...structuredClone(b),id:'earliest',start:40,end:60}];
 c.events=[{id:'sound',kind:'sound',owner:a.id,start:5,duration:2},{id:'fx',kind:'fx',owner:a.id,start:8,duration:3}];
 c.camera.keys={position:[{frame:0,value:[0,0,0]},{frame:100,value:[10,20,30]}],fovH:[{frame:0,value:50},{frame:100,value:70}],focus:[{frame:0,value:[1,0,0]},{frame:100,value:[3,0,0]}],blur:[{frame:0,value:0},{frame:100,value:20}]};
 c.camera.focusTarget={actorId:a.id,boneIndex:0};
 c.camera.clips=[{id:'cam',start:0,end:100,camera:{...structuredClone(c.camera),position:[99,99,99],keys:{}}}];
 c.camera.focusClips=[{id:'focus',start:0,end:100,focus:[9,9,9],blur:99,keys:{}}];
 const other=structuredClone(c);other.id='other';p.cuts.push(other);return {p,a,c,b};
}
test('primary deletion promotes earliest extra preserving remaining clips and unrelated graph',()=>{
 const {p,a,c}=fixture(),before=structuredClone(p);const r=deleteTimelineClip(p,c.id,{kind:'actor',id:a.id,clipId:'primary'});
 assert.equal(c.actors[a.id].id,'earliest');assert.deepEqual(c.actors[a.id].clips.map(x=>x.id),['later']);assert.equal(c.duration,150);
 assert.deepEqual(p.actors,before.actors);assert.deepEqual(p.assets,before.assets);assert.deepEqual(p.cuts[1],before.cuts[1]);assert.deepEqual(c.events,before.cuts[0].events);
 assert.deepEqual(r,{selection:{kind:'actor',id:a.id,clipId:'earliest'},kind:'actor',deleted:true});validateProject(p);
});
test('actor without clipId deletes evaluated clip at supplied frame',()=>{const {p,a,c}=fixture();deleteTimelineClip(p,c.id,{kind:'actor',id:a.id},{frame:50});assert.deepEqual(c.actors[a.id].clips.map(x=>x.id),['later']);assert.equal(c.actors[a.id].start,0)});
test('last actor action removal keeps project actor assets owned events and other cuts intact',()=>{const {p,a,c,b}=fixture();delete b.clips;const before=structuredClone(p);const r=deleteTimelineClip(p,c.id,{kind:'actor',id:a.id});assert.equal(c.actors[a.id],undefined);assert.deepEqual(p.actors,before.actors);assert.deepEqual(p.assets,before.assets);assert.deepEqual(c.events,before.cuts[0].events);assert.deepEqual(p.cuts[1],before.cuts[1]);assert.deepEqual(r.selection,{kind:'actor',id:a.id});validateProject(p)});
for(const kind of ['camera','focus'])test(kind+' overlay deletion preserves root and opposite overlays',()=>{const {p,c}=fixture(),before=structuredClone(c.camera),array=kind==='camera'?'clips':'focusClips';deleteTimelineClip(p,c.id,{kind,clipId:kind==='camera'?'cam':'focus'});before[array]=[];assert.deepEqual(c.camera,before);validateProject(p)});
test('base camera delete freezes own evaluated lane and preserves focus plus nested overlays',()=>{const {p,c}=fixture(),before=structuredClone(c.camera);c.camera.path={enabled:false,marker:'remove'};const r=deleteTimelineClip(p,c.id,{kind:'camera'},{frame:50});assert.deepEqual(c.camera.position,[5,10,15]);assert.equal(c.camera.fovH,60);assert.equal(c.camera.path,undefined);assert.equal(c.camera.keys.position,undefined);assert.equal(c.camera.keys.fovH,undefined);assert.deepEqual(c.camera.keys.focus,before.keys.focus);assert.deepEqual(c.camera.focusTarget,before.focusTarget);assert.deepEqual(c.camera.clips,before.clips);assert.deepEqual(c.camera.focusClips,before.focusClips);assert.equal(c.camera.baseClipEnabled,false);assert.equal(r.selection,null);validateProject(p)});
test('base focus deletion freezes own lane and clears target preserving camera motion',()=>{const {p,c}=fixture(),before=structuredClone(c.camera);deleteTimelineClip(p,c.id,{kind:'focus'},{frame:50});assert.deepEqual(c.camera.focus,[2,0,0]);assert.equal(c.camera.blur,10);assert.equal(c.camera.focusTarget,null);assert.equal(c.camera.keys.focus,undefined);assert.equal(c.camera.keys.blur,undefined);assert.deepEqual(c.camera.keys.position,before.keys.position);assert.deepEqual(c.camera.clips,before.clips);assert.deepEqual(c.camera.focusClips,before.focusClips);assert.equal(c.camera.baseFocusClipEnabled,false);validateProject(p)});
for(const id of ['sound','fx'])test(id+' selected event removes only that cue',()=>{const {p,c}=fixture();deleteTimelineClip(p,c.id,{kind:'event',id});assert.deepEqual(c.events.map(e=>e.id),[id==='sound'?'fx':'sound']);assert.equal(c.duration,150)});
test('invalid stale selections reject atomically including disabled bases',()=>{
 for(const selection of [null,{kind:'actor',id:'gone'},{kind:'actor',id:'ACTOR',clipId:'gone'},{kind:'camera',clipId:'gone'},{kind:'focus',clipId:'gone'},{kind:'event',id:'gone'},{kind:'unknown'},{kind:'camera'},{kind:'focus'}]){
  const {p,a,c}=fixture();c.camera.baseClipEnabled=false;c.camera.baseFocusClipEnabled=false;if(selection?.id==='ACTOR')selection.id=a.id;const before=structuredClone(p);assert.throws(()=>deleteTimelineClip(p,c.id,selection));assert.deepEqual(p,before);
 }
});
test('missing cut or invalid frame rejects without editing',()=>{const {p,a,c}=fixture(),before=structuredClone(p);assert.throws(()=>deleteTimelineClip(p,'gone',{kind:'actor',id:a.id}));assert.throws(()=>deleteTimelineClip(p,c.id,{kind:'camera'},{frame:NaN}));assert.deepEqual(p,before)});
test('History undo and redo restores deleted primary and preserves duration',()=>{const {p,a,c}=fixture(),h=new History(p),before=structuredClone(p);h.edit(q=>deleteTimelineClip(q,c.id,{kind:'actor',id:a.id,clipId:'primary'}));assert.equal(h.value.cuts[0].actors[a.id].id,'earliest');h.undo();assert.deepEqual(h.value,before);h.redo();assert.equal(h.value.cuts[0].actors[a.id].id,'earliest');assert.equal(h.value.cuts[0].duration,150)});

