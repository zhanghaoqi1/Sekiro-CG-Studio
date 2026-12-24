import {test} from 'node:test';import assert from 'node:assert/strict';
import * as curves from '../editor/core/curves.mjs';
import {CurveEditor} from '../editor/curve-editor.mjs';import {newProject,History} from '../editor/core/project.mjs';
const key=(frame,value)=>({frame,value,native:{source:frame},mode:'linear'});
const camera=()=>({keys:{position:[key(0,[0,1,2]),key(30,[3,4,5]),key(60,[6,7,8])],rotation:[key(0,[0,0,0,1]),key(30,[0,.5,0,.866]),key(90,[0,1,0,0])],fovH:[key(30,55),key(100,65)],focus:[key(30,[1,2,3])],blur:[key(30,10)]}});
const move=(cam,property,frames,options={})=>curves.translateLinkedCurveKeys(cam,property,property==='pathProgress'?cam.path.progress:cam.keys[property],frames,{duration:120,axis:0,frameDelta:12,...options});
test('camera linkage moves same-frame sparse raw rotation and FOV records, values affect active axis only',()=>{
 const cam=camera(),before=structuredClone(cam),result=move(cam,'position',[30],{valueDelta:2});
 assert.deepEqual(result.tracks.position[1],{...cam.keys.position[1],frame:42,value:[5,4,5]});
 assert.deepEqual(result.tracks.rotation,[cam.keys.rotation[0],{...cam.keys.rotation[1],frame:42},cam.keys.rotation[2]]);assert.equal(result.tracks.rotation.length,3);
 assert.deepEqual(result.tracks.fovH,[{...cam.keys.fovH[0],frame:42},cam.keys.fovH[1]]);assert.equal(result.tracks.rotationEuler,undefined);assert.equal(result.tracks.focus,undefined);assert.deepEqual(cam,before);
});
test('focus linkage affects blur only and does not create missing counterpart keys',()=>{
 const cam=camera(),result=move(cam,'focus',[30]);assert.deepEqual(Object.keys(result.tracks).sort(),['blur','focus']);assert.equal(result.tracks.blur[0].frame,42);
 cam.keys.blur=[key(50,20)];const missing=move(cam,'focus',[30]);assert.equal(missing.tracks.blur,undefined);assert.equal(cam.keys.blur[0].frame,50);
});
test('vertical-only movement leaves every counterpart record and its metadata untouched',()=>{
 const cam=camera();cam.keys.rotation[1].curve={0:{tangent:'auto'}};
 const before=structuredClone(cam),result=move(cam,'position',[30],{frameDelta:0,valueDelta:2});
 assert.deepEqual(Object.keys(result.tracks),['position']);assert.deepEqual(cam,before);assert.equal(result.tracks.position[1].value[0],5);
});
test('any linked property collision rejects the entire move including active value changes',()=>{
 const cam=camera();cam.keys.fovH.push(key(42,90));const before=structuredClone(cam);
 assert.throws(()=>move(cam,'position',[30],{valueDelta:7}),/冲突/);assert.deepEqual(cam,before);
});
test('authored Euler tracks take priority and enabled paths link progress while preserving geometry',()=>{
 const cam=camera();cam.keys.rotationEuler=[key(30,[10,20,30])];cam.path={enabled:true,points:[[1,2,3],[4,5,6]],progress:[key(30,.2),key(120,1)],start:0,end:120};
 const fromFov=move(cam,'fovH',[30]);assert.equal(fromFov.tracks.rotationEuler[0].frame,42);assert.equal(fromFov.tracks.rotation,undefined);assert.equal(fromFov.tracks.position,undefined);assert.equal(fromFov.tracks.pathProgress[0].frame,42);
 const fromPath=move(cam,'pathProgress',[30],{valueDelta:2});assert.equal(fromPath.tracks.pathProgress[0].value,1);assert.equal(fromPath.tracks.rotationEuler[0].frame,42);assert.deepEqual(cam.path.points,[[1,2,3],[4,5,6]]);
});
function fixture(link=true){
 const p=newProject();p.cuts[0].camera={...p.cuts[0].camera,...camera()};const h=new History(p),editor=Object.create(CurveEditor.prototype);let edits=0,message='';
 editor.$=id=>id==='curveLinkProperties'?{checked:link}:{value:id==='curveProperty'?'position':'0'};
 editor.getCut=()=>h.value.cuts[0];editor.edit=fn=>{h.edit(fn);edits++};editor.status=m=>message=m;editor.render=()=>{};editor.selection=new Set([30]);editor.active=30;
 return {editor,h,edits:()=>edits,message:()=>message};
}
test('linked numeric edit and drag commit use one History step and preserve source metadata on redo',()=>{
 const {editor,h,edits}=fixture(),before=JSON.stringify(h.value);
 assert.equal(editor.moveFrames(12),true);assert.equal(edits(),1);const after=JSON.stringify(h.value);assert.equal(h.value.cuts[0].camera.keys.fovH[0].frame,42);
 h.undo();assert.equal(JSON.stringify(h.value),before);h.redo();assert.equal(JSON.stringify(h.value),after);
 // The pointer handler uses this same translation/commit pair with a value delta.
 const result=editor.translation(5,2);assert.equal(editor.commitTranslation(result),true);assert.equal(edits(),2);assert.equal(h.value.cuts[0].camera.keys.rotation[1].frame,47);assert.deepEqual(h.value.cuts[0].camera.keys.rotation[1].value,[0,.5,0,.866]);
});
test('linked collision creates no history and OFF retains independent property movement',()=>{
 const {editor,h,edits,message}=fixture();h.value.cuts[0].camera.keys.fovH.push(key(42,90));const before=JSON.stringify(h.value);
 assert.equal(editor.moveFrames(12),false);assert.equal(edits(),0);assert.match(message(),/冲突/);assert.equal(JSON.stringify(h.value),before);
 const independent=fixture(false);assert.equal(independent.editor.moveFrames(12),true);assert.equal(independent.h.value.cuts[0].camera.keys.fovH[0].frame,30);
});
