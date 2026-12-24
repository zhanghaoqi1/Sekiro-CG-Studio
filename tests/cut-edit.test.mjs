import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deleteCut,createBlankCut,nextCutName} from '../editor/core/cut-edit.mjs';
import {newProject,cloneCut,History} from '../editor/core/project.mjs';
test('cut deletion is a single undoable edit preserving actors and other cuts',()=>{const p=newProject(),first=p.cuts[0],middle=cloneCut(p,first.id),last=cloneCut(p,middle.id);last.duration=40;const h=new History(p);let selection;h.edit(next=>selection=deleteCut(next,middle.id,{selectedCutId:middle.id,frame:99}));assert.deepEqual(selection,{cutId:last.id,frame:40});assert.deepEqual(h.value.cuts.map(c=>c.id),[first.id,last.id]);h.undo();assert.deepEqual(h.value,p);h.redo();assert.equal(h.value.cuts.length,2)});
test('deleting final selected cut chooses previous and deleting other cut keeps selection',()=>{const p=newProject(),first=p.cuts[0],last=cloneCut(p,first.id);assert.deepEqual(deleteCut(p,last.id,{selectedCutId:first.id,frame:20}),{cutId:first.id,frame:20});cloneCut(p,first.id);assert.equal(deleteCut(p,p.cuts[1].id,{selectedCutId:p.cuts[1].id,frame:0}).cutId,first.id)});
test('last cut and unknown cut deletion reject atomically',()=>{const p=newProject(),h=new History(p);assert.throws(()=>h.edit(next=>deleteCut(next,p.cuts[0].id)),/至少保留一个分镜/);assert.equal(h.past.length,0);assert.throws(()=>deleteCut(p,'missing'),/分镜不存在/);assert.equal(p.cuts.length,1)});

test('blank cut preserves library but inherits no actors, animation, cues or native provenance',()=>{
 const p=newProject({anchor:[100,5,200]}),source=p.cuts[0];
 Object.assign(source,{nativeCutIndex:8,nativeAnchor:[7,8,9],nativeGparam:{source:'original'},actors:{wolf:{assetId:'motion'}},events:[{id:'cue',kind:'sound',start:1}],camera:{...source.camera,keys:{position:[{frame:0,value:[9,9,9]}]},path:{enabled:true},clips:[{id:'overlay'}]}});
 p.assets.motion={id:'motion'};p.actors.push({id:'wolf'});
 const before=structuredClone(p),cut=createBlankCut(p,{afterCutId:source.id,duration:220});
 assert.equal(cut.duration,220);assert.deepEqual(cut.actors,{});assert.deepEqual(cut.events,[]);
 assert.deepEqual(cut.camera.position,[100,6.6,196]);assert.deepEqual(cut.camera.focus,[100,6,200]);assert.deepEqual(cut.camera.keys,{});
 assert.equal(cut.camera.baseClipEnabled,false);assert.equal(cut.camera.baseFocusClipEnabled,false);
 for(const key of ['nativeCutIndex','nativeAnchor'])assert.equal(Object.hasOwn(cut,key),false);
 assert.deepEqual(cut.nativeGparam,source.nativeGparam);
 for(const key of ['path','clips','focusClips','nativeDof'])assert.equal(Object.hasOwn(cut.camera,key),false);
 assert.deepEqual(p.assets,before.assets);assert.deepEqual(p.actors,before.actors);assert.deepEqual(source,before.cuts[0]);
});

test('blank cut is undoable and names avoid collisions after deletion and reorder',()=>{
 const p=newProject(),second=createBlankCut(p),third=createBlankCut(p);deleteCut(p,second.id);p.cuts.reverse();
 assert.equal(nextCutName(p),'cut0030');const h=new History(p);h.edit(next=>createBlankCut(next,{afterCutId:third.id}));
 assert.equal(h.value.cuts[1].name,'cut0020');assert.equal(new Set(h.value.cuts.map(c=>c.name)).size,3);
 h.undo();assert.deepEqual(h.value,p);h.redo();assert.equal(h.value.cuts.length,3);
});

test('invalid blank duration and insertion reject without mutation',()=>{
 const p=newProject(),before=structuredClone(p);
 for(const duration of [0,-1,1.5,NaN])assert.throws(()=>createBlankCut(p,{duration}),/正整数/);
 assert.throws(()=>createBlankCut(p,{afterCutId:'missing'}),/分镜不存在/);assert.deepEqual(p,before);
});

test('blank shot inherits previous look without inheriting motion and retains map bank references',()=>{const p=newProject(),c=p.cuts[0];c.nativeGparam={groups:{light:{mode:'inherit',values:{'0':2},profileId:10},fog:{mode:'inherit',seedOnly:true,values:{'0':0},profileId:0,references:[{bank:1,id:0}]}}};c.camera.nativeDof={mode:'override',profileId:10,values:{Enable:true}};const b=createBlankCut(p);assert.equal(b.nativeGparam.groups.light.mode,'override');assert.equal(b.nativeGparam.groups.fog.mode,'inherit');assert.deepEqual(b.nativeGparam.groups.fog.references,[{bank:1,id:0}]);assert.equal(b.camera.nativeDof.mode,'override');assert.deepEqual(b.actors,{});assert.deepEqual(b.camera.keys,{})});
