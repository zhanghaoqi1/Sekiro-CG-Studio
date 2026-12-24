import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as curves from '../editor/core/curves.mjs';
import {CurveEditor} from '../editor/curve-editor.mjs';
import {newProject,History} from '../editor/core/project.mjs';
const move=(keys,frames,options={})=>curves.translateCurveKeys(keys,frames,{axis:1,duration:120,...options});
test('translation moves actual records, preserves metadata and isolates the chosen axis',()=>{
 const source=[0,30,60,90,120].map(frame=>({frame,value:[frame,2,3],mode:'bezier',bezier:{1:[.2,3,.8,-2]},tag:{name:String(frame)}})),before=structuredClone(source);
 const result=move(source,[30,60],{frameDelta:12,valueDelta:5});
 assert.deepEqual(result.frames,[42,72]);assert.equal(result.frameDelta,12);
 assert.deepEqual(result.keys.map(k=>k.frame),[0,42,72,90,120]);
 assert.deepEqual(result.keys[1],{...source[1],frame:42,value:[30,7,3]});assert.deepEqual(source,before);
});
test('boundaries clamp the entire group without changing spacing',()=>{
 const keys=[{frame:10,value:1},{frame:40,value:2}];
 assert.deepEqual(move(keys,[10,40],{frameDelta:-100}).frames,[0,30]);
 assert.deepEqual(move(keys,[10,40],{frameDelta:100}).frames,[90,120]);
});
test('trimmed cuts retain unselected future records while moving in-range selection',()=>{
 const keys=[0,30,60,180].map(frame=>({frame,value:[frame,2,3],native:{retained:frame===180},bezier:{1:[.2,3,.8,-2]}})),before=structuredClone(keys);
 const result=move(keys,[30,60],{frameDelta:12});
 assert.deepEqual(result.frames,[42,72]);assert.deepEqual(result.keys.at(-1),keys.at(-1));assert.deepEqual(keys,before);
});
test('retained selected groups can move fully into the cut with a valid shared delta interval',()=>{
 const keys=[200,230].map(frame=>({frame,value:1}));
 assert.deepEqual(move(keys,[200,230],{frameDelta:-1000}).frames,[0,30]);
 assert.deepEqual(move(keys,[200,230],{frameDelta:0}).frames,[90,120]);
 const collision=[{frame:0,value:1},...keys];assert.throws(()=>move(collision,[200,230],{frameDelta:-1000}),/冲突|collision/);
});
test('a selected group wider than the cut fails atomically instead of using an inverted clamp',()=>{
 const keys=[0,200].map(frame=>({frame,value:1})),before=structuredClone(keys);
 assert.throws(()=>move(keys,[0,200],{frameDelta:-50,valueDelta:3}),/跨度|span/);assert.deepEqual(keys,before);
});
test('collisions reject the entire move including value change',()=>{
 const keys=[0,30,60].map(frame=>({frame,value:1})),before=structuredClone(keys);
 assert.throws(()=>move(keys,[30],{frameDelta:30,valueDelta:8}),/冲突|collision/);
 assert.deepEqual(keys,before);
 assert.throws(()=>move(keys,[0,30],{frameDelta:30}),/冲突|collision/);
 assert.deepEqual(move(keys,[0,30,60],{frameDelta:30}).frames,[30,60,90]);
});
test('invalid times, duplicate times and absent selection are rejected atomically',()=>{
 for(const frame of [NaN,Infinity,1.5,-1])assert.throws(()=>move([{frame,value:0}],[frame]));
 assert.throws(()=>move([{frame:0,value:0},{frame:0,value:1}],[0]));
 assert.throws(()=>move([{frame:0,value:0}],[0,0]));
 assert.throws(()=>move([{frame:0,value:0}],[2]));
 for(const options of [{frameDelta:1.5},{frameDelta:Infinity},{valueDelta:NaN},{duration:1.2},{axis:4}])assert.throws(()=>move([{frame:0,value:[1,2,3]}],[0],options));
});
test('scalar camera bounds and path progress apply during translation',()=>{
 assert.equal(move([{frame:0,value:.9}],[0],{frameDelta:1,valueDelta:4,property:'pathProgress',axis:0}).keys[0].value,1);
 assert.equal(move([{frame:0,value:7}],[0],{valueDelta:-20,property:'fovH',axis:0}).keys[0].value,5);
});
test('horizontal movement refreshes automatic controls on every affected vector axis',()=>{
 const keys=[{frame:0,value:[0,0,0],curveModes:{0:'bezier',1:'bezier'},bezier:{0:[.3,3,.7,-3],1:[.3,6,.7,-6]}},{frame:30,value:[10,20,30],tangentModes:{0:'auto',1:'auto'},curveModes:{0:'bezier',1:'bezier'},bezier:{0:[.3,3,.7,-3],1:[.3,6,.7,-6]}},{frame:90,value:[0,0,0]}];
 const before=structuredClone(keys),result=move(keys,[30],{frameDelta:10,axis:2});
 assert.deepEqual(keys,before);assert.notDeepEqual(result.keys[0].bezier[0],keys[0].bezier[0]);assert.notDeepEqual(result.keys[0].bezier[1],keys[0].bezier[1]);
 assert.deepEqual(result.keys.map(k=>k.value),keys.map(k=>k.value));
});
function editorFixture(property='position'){
 const p=newProject(),h=new History(p),editor=Object.create(CurveEditor.prototype);let edits=0,message='';
 p.cuts[0].camera.keys.position=[0,30,60,90,120].map(frame=>({frame,value:[frame,2,3]}));
 editor.$=id=>({value:id==='curveProperty'?property:'1'});editor.getCut=()=>h.value.cuts[0];
 editor.edit=fn=>{h.edit(fn);edits++};editor.status=m=>message=m;editor.render=()=>{};
 editor.selection=new Set([30,60,90]);editor.active=60;
 return {editor,h,edits:()=>edits,message:()=>message};
}
test('real editor numeric translation follows selection and is one lossless undo transaction',()=>{
 const {editor,h,edits}=editorFixture(),before=JSON.stringify(h.value);
 assert.equal(editor.moveFrames(12),true);assert.equal(edits(),1);
 assert.deepEqual([...editor.selection],[42,72,102]);assert.equal(editor.active,72);
 const after=JSON.stringify(h.value);assert.deepEqual(JSON.parse(after).cuts[0].camera.keys.position.map(k=>k.frame),[0,42,72,102,120]);
 h.undo();assert.equal(JSON.stringify(h.value),before);h.redo();assert.equal(JSON.stringify(h.value),after);
});
test('real editor collision and driven-position rejection create no history or selection change',()=>{
 const {editor,h,edits,message}=editorFixture(),before=JSON.stringify(h.value);
 assert.equal(editor.moveFrames(30),false);assert.match(message(),/冲突/);assert.equal(edits(),0);assert.equal(JSON.stringify(h.value),before);
 h.value.cuts[0].camera.path={enabled:true};assert.equal(editor.moveFrames(12),false);assert.equal(edits(),0);assert.deepEqual([...editor.selection],[30,60,90]);
});
test('Euler translation preserves raw quaternion records; dense sampling collisions remain explicit',()=>{
 const {editor,h,edits,message}=editorFixture('rotation'),camera=h.value.cuts[0].camera;
 camera.keys.rotation=[{frame:0,value:[0,0,0,1]},{frame:150,value:[0,0,1,0]}];const raw=structuredClone(camera.keys.rotation);
 assert.equal(editor.moveFrames(1),false);assert.equal(edits(),0);assert.match(message(),/冲突/);assert.deepEqual(camera.keys.rotation,raw);
 camera.keys.rotationEuler=[0,30,60,90,120].map(frame=>({frame,value:[0,frame,0]}));
 assert.equal(editor.moveFrames(12),true);assert.deepEqual(h.value.cuts[0].camera.keys.rotation,raw);
 assert.deepEqual(h.value.cuts[0].camera.keys.rotationEuler.map(k=>k.frame),[0,42,72,102,120]);
});
