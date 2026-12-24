import test from 'node:test';import assert from 'node:assert/strict';
import {restoreEditedBaseClips} from '../editor/core/clip-edit.mjs';
const project=()=>({cuts:[{id:'c',camera:{position:[0,0,0],rotation:[0,0,0,1],fovH:55,focus:[0,1,0],blur:0,baseClipEnabled:false,baseFocusClipEnabled:false,keys:{}}}]});
test('authoring a deleted camera or focus lane restores only the edited clip',()=>{
 for(const key of ['position','rotation','rotationEuler','fovH','focus','blur']){
  const a=project(),b=structuredClone(a);b.cuts[0].camera.keys[key]=[{frame:1,value:2}];restoreEditedBaseClips(a,b);
  assert.equal(b.cuts[0].camera.baseClipEnabled,!['focus','blur'].includes(key));assert.equal(b.cuts[0].camera.baseFocusClipEnabled,['focus','blur'].includes(key));
 }
});
test('path, static and target edits restore clips, overlays and no-op do not',()=>{
 for(const [key,value,flag]of [['path',{enabled:true},'baseClipEnabled'],['position',[1,2,3],'baseClipEnabled'],['focusTarget',{actorId:'hero'},'baseFocusClipEnabled']]){
  const a=project(),b=structuredClone(a);b.cuts[0].camera[key]=value;restoreEditedBaseClips(a,b);assert.equal(b.cuts[0].camera[flag],true);
 }
 const a=project(),b=structuredClone(a);b.cuts[0].camera.clips=[{id:'overlay'}];b.cuts[0].camera.focusClips=[{id:'focus-overlay'}];restoreEditedBaseClips(a,b);assert.equal(b.cuts[0].camera.baseClipEnabled,false);assert.equal(b.cuts[0].camera.baseFocusClipEnabled,false);
});
test('deletion itself does not restore a lane',()=>{
 const a=project(),b=structuredClone(a);a.cuts[0].camera.baseClipEnabled=true;a.cuts[0].camera.keys.position=[{frame:1,value:[1,2,3]}];restoreEditedBaseClips(a,b);assert.equal(b.cuts[0].camera.baseClipEnabled,false);
});
