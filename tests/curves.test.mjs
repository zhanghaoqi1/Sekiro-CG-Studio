import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as curves from '../editor/core/curves.mjs';
import {History,newProject} from '../editor/core/project.mjs';

test('zoom keeps the pointer value fixed and does not change the other axis',()=>{
 assert.equal(typeof curves.zoomCurveRange,'function');
 assert.deepEqual(curves.zoomCurveRange([0,100],2,25),[12.5,62.5]);
 assert.deepEqual(curves.zoomCurveRange([-10,10],.5,0),[-20,20]);
});
test('marquee accepts either drag direction and selects only current-axis values',()=>{
 assert.equal(typeof curves.keysInCurveBox,'function');
 const keys=[{frame:0,value:[100,0,0]},{frame:5,value:[1,3,0]},{frame:10,value:[2,8,0]}];
 assert.deepEqual(curves.keysInCurveBox(keys,1,{frames:[10,4],values:[8,2]}),[5,10]);
 assert.deepEqual(curves.keysInCurveBox(keys,0,{frames:[4,10],values:[2,8]}),[10]);
});
test('smoothing attenuates a spike without changing endpoints, times, modes or the source',()=>{
 assert.equal(typeof curves.smoothCurveKeys,'function');
 const source=[{frame:0,value:0,mode:'linear'},{frame:5,value:10,mode:'bezier',control:[.2,.3,.6,.8]},{frame:10,value:0,mode:'linear'}];
 const smoothed=curves.smoothCurveKeys(source,[0,5,10],0,{strength:.5,iterations:1});
 assert.deepEqual(smoothed.map(k=>k.value),[0,5,0]);assert.equal(source[1].value,10);
 assert.deepEqual(smoothed[1],{...source[1],value:5});
 assert.deepEqual(curves.smoothCurveKeys(source,[0,5,10],0,{strength:.5,iterations:2}).map(k=>k.value),[0,2.5,0]);
});
test('smoothing preserves linear motion sampled at irregular frame intervals and other axes',()=>{
 assert.equal(typeof curves.smoothCurveKeys,'function');
 const source=[{frame:0,value:[0,20,30]},{frame:2,value:[2,21,31]},{frame:10,value:[10,22,32]}];
 assert.deepEqual(curves.smoothCurveKeys(source,[0,2,10],0,{strength:1,iterations:4}),source);
 const spike=structuredClone(source);spike[1].value[0]=8;
 assert.deepEqual(curves.smoothCurveKeys(spike,[0,2,10],0,{strength:1})[1].value,[2,21,31]);
});
test('smoothing isolates disjoint selections, unselected points and hold segments',()=>{
 assert.equal(typeof curves.smoothCurveKeys,'function');
 const source=[0,10,0,90,0,10,0].map((value,frame)=>({frame,value}));
 assert.deepEqual(curves.smoothCurveKeys(source,[0,1,2,4,5,6],0,{strength:1}).map(k=>k.value),[0,0,0,90,0,0,0]);
 assert.deepEqual(curves.smoothCurveKeys(source,[1,2],0,{strength:1}),source);
 source[0].mode='hold';assert.equal(curves.smoothCurveKeys(source,[0,1,2],0,{strength:1})[1].value,10);
});
test('batch offset changes only selected components and respects bounded camera parameters',()=>{
 assert.equal(typeof curves.offsetCurveKeys,'function');
 const keys=[{frame:0,value:[1,2,3]},{frame:1,value:[4,5,6]},{frame:2,value:[7,8,9]}];
 assert.deepEqual(curves.offsetCurveKeys(keys,[0,2],1,-2).map(k=>k.value),[[1,0,3],[4,5,6],[7,6,9]]);
 assert.equal(keys[0].value[1],2);
 assert.deepEqual(curves.offsetCurveKeys([{frame:0,value:145},{frame:1,value:100}],[0,1],0,10,'fovH').map(k=>k.value),[150,110]);
});
test('one smoothing batch is exactly one undoable edit and survives serialization',()=>{
 assert.equal(typeof curves.smoothCurveKeys,'function');
 const p=newProject();p.cuts[0].camera.keys.position=[0,10,0].map((v,i)=>({frame:i*5,value:[v,1,2]}));
 const h=new History(p);h.edit(p=>p.cuts[0].camera.keys.position=curves.smoothCurveKeys(p.cuts[0].camera.keys.position,[0,5,10],0,{strength:.5}));
 assert.equal(h.value.cuts[0].camera.keys.position[1].value[0],5);
 h.undo();assert.equal(h.value.cuts[0].camera.keys.position[1].value[0],10);
 h.redo();assert.equal(JSON.parse(JSON.stringify(h.value)).cuts[0].camera.keys.position[1].value[0],5);
});
test('curve drawing samples preserve holds, smooth interpolation and endpoint values',()=>{
 assert.equal(typeof curves.sampleCurveValues,'function');
 const keys=[{frame:10,value:10},{frame:0,value:0,mode:'smooth'}];
 assert.deepEqual(curves.sampleCurveValues(keys,[-5,0,2.5,10,20],0,0),[0,0,1.5625,10,10]);
 assert.deepEqual(curves.sampleCurveValues([{frame:0,value:[1,2],mode:'hold'},{frame:10,value:[3,4]}],[5,10],1,0),[2,4]);
 assert.deepEqual(curves.sampleCurveValues([],[0,5],0,-4),[-4,-4]);
});
test('scrollbars represent offscreen ranges without altering the viewport scale',()=>{
 assert.equal(typeof curves.curveScrollModel,'function');
 const x=curves.curveScrollModel([25,75],[0,100],400);
 assert.equal(x.visible,true);assert.equal(x.content,800);assert.equal(x.offset,200);
 assert.deepEqual(curves.scrollCurveRange(x,400),[50,100]);
 assert.equal(curves.curveScrollModel([0,100],[0,100],400).visible,false);
 const y=curves.curveScrollModel([0,5],[-5,15],200,true);
 assert.equal(y.offset,400);assert.deepEqual(curves.scrollCurveRange(y,0),[10,15]);
 const negative=curves.curveScrollModel([-50,0],[0,100],400);
 assert.equal(negative.offset,0);assert.equal(negative.visible,true);
});
