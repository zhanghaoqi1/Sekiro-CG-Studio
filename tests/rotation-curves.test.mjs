import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../editor/core/rotation-curves.mjs';
import {evaluateCamera} from '../editor/core/evaluate.mjs';
const orientation=(a,b)=>assert.ok(Math.abs(a.reduce((s,v,i)=>s+v*b[i],0))>1-1e-9,`${a} != ${b}`);
const cut=(duration=12)=>({duration,camera:{rotation:[0,0,0,1],keys:{},position:[0,0,0],focus:[0,0,1],fovH:55}});
test('rotation authoring API is available',()=>assert.equal(typeof R.rotationCurveKeys,'function'));
test('viewing native quaternion curve preserves original data and all integer orientations',()=>{
 const c=cut(),q=R.quaternionFromEuler([20,179,35]),z=R.quaternionFromEuler([70,181,80]);
 c.camera.keys.rotation=[{frame:0,value:q,mode:'smooth',native:{id:42}},{frame:12,value:z.map(v=>-v)}];
 const original=structuredClone(c),samples=Array.from({length:13},(_,f)=>evaluateCamera(c,f).rotation);
 const keys=R.rotationCurveKeys(c);assert.deepEqual(c,original);assert.equal(keys.length,13);
 keys[0].value[0]+=360;assert.deepEqual(c,original);
 R.commitRotationCurve(c,R.rotationCurveKeys(c));assert.deepEqual(c.camera.keys.rotation,original.camera.keys.rotation);
 for(let f=0;f<=12;f++)orientation(samples[f],evaluateCamera(c,f).rotation);
});
test('continuous YXZ equivalent branches cross wraps and coupled gimbal without artificial jumps',()=>{
 let previous;for(let x=75;x<=105;x+=.25){const degrees=[x,179+(x-75)*.1,25+(x-75)*.2],q=R.quaternionFromEuler(degrees);const v=R.eulerFromQuaternionContinuous(q,previous);orientation(R.quaternionFromEuler(v),q);if(previous)assert.ok(Math.max(...v.map((n,i)=>Math.abs(n-previous[i])))<1);previous=v;}
 const a=R.eulerFromQuaternionContinuous(R.quaternionFromEuler([0,179,0]));const b=R.eulerFromQuaternionContinuous(R.quaternionFromEuler([0,-179,0]),a);assert.ok(Math.abs(b[1]-181)<1e-8);
});
test('Euler scalar Bezier evaluation and bake preserve actual active integer output',()=>{
 const c=cut(4);c.camera.keys.rotation=[{frame:0,value:[0,0,0,1],native:1}];
 R.commitRotationCurve(c,[{frame:0,value:[10,20,30],mode:'linear',curveModes:{1:'bezier'},bezier:{1:[.2,100,.8,-5]},native:{tag:1}},{frame:4,value:[30,80,70],mode:'smooth'}]);
 const q=evaluateCamera(c,2).rotation;assert.ok(Math.abs(q.reduce((s,x)=>s+x*x,0)-1)<1e-12);assert.notDeepEqual(q,R.quaternionFromEuler([20,50,50]));
 const before=Array.from({length:5},(_,f)=>evaluateCamera(c,f).rotation);R.bakeRotationEuler(c);assert.equal(c.camera.keys.rotationEuler,undefined);for(let f=0;f<=4;f++)orientation(before[f],evaluateCamera(c,f).rotation);
});
test('direct quaternion edits synchronize live Euler preserving metadata and invalidate cached derived keys',()=>{
 const c=cut(2);const initial=R.rotationCurveKeys(c);c.camera.rotation=R.quaternionFromEuler([10,20,30]);assert.notDeepEqual(R.rotationCurveKeys(c),initial);
 R.commitRotationCurve(c,[{frame:0,value:[0,179,0],native:{x:2},curveModes:{0:'hold'}},{frame:2,value:[0,181,0]}]);
 R.setCameraRotation(c.camera,0,R.quaternionFromEuler([0,-178,0]));assert.deepEqual(c.camera.keys.rotationEuler[0].native,{x:2});assert.deepEqual(c.camera.keys.rotationEuler[0].curveModes,{0:'hold'});assert.ok(Math.abs(c.camera.keys.rotationEuler[0].value[1]-182)<1e-8);orientation(evaluateCamera(c,0).rotation,R.quaternionFromEuler([0,-178,0]));
});
test('invalid commits are atomic and detached authored keys preserve all author metadata',()=>{
 const c=cut();R.commitRotationCurve(c,[{frame:0,value:[1,2,3],mode:'bezier',bezier:{0:[.2,4,.8,5]},native:{id:3}}]);const before=structuredClone(c);
 assert.throws(()=>R.commitRotationCurve(c,[{frame:0,value:[NaN,0,0]}]));assert.deepEqual(c,before);
 assert.throws(()=>R.commitRotationCurve(c,[{frame:0,value:[0,0,0]},{frame:0,value:[1,1,1]}]));assert.deepEqual(c,before);
 const keys=R.rotationCurveKeys(c);keys[0].native.id=9;assert.deepEqual(c,before);
});
test('shortening a cut retains editable Euler key times beyond the current duration',()=>{
 const c=cut(10);R.commitRotationCurve(c,[{frame:0,value:[0,170,0]},{frame:10,value:[0,190,0],native:{id:2}}]);c.duration=3;
 const keys=R.rotationCurveKeys(c);keys[0].value[1]+=1;R.commitRotationCurve(c,keys);assert.equal(c.camera.keys.rotationEuler.at(-1).frame,10);
 const expected=Array.from({length:4},(_,f)=>evaluateCamera(c,f).rotation);R.bakeRotationEuler(c);for(let f=0;f<=3;f++)orientation(expected[f],evaluateCamera(c,f).rotation);
});
test('negative gimbal, antipodal quaternions and complete coupled rotations retain equivalent poses',()=>{
 let previous;for(let x=-75;x>=-105;x-=.25){const q=R.quaternionFromEuler([x,45+x*.3,-130+x*.2]),v=R.eulerFromQuaternionContinuous(q.map(n=>-n),previous);orientation(R.quaternionFromEuler(v),q);if(previous)assert.ok(Math.max(...v.map((n,i)=>Math.abs(n-previous[i])))<1);previous=v;}
});
test('bake stages all evaluated output before retirement and commits detached values',()=>{
 const c=cut(4);R.commitRotationCurve(c,[{frame:0,value:[10,20,30]},{frame:4,value:[40,60,80]}]);const before=structuredClone(c);
 assert.throws(()=>R.bakeRotationEuler(c,f=>f===3?[NaN,0,0,1]:evaluateCamera(c,f).rotation));assert.deepEqual(c,before);
 const q=R.quaternionFromEuler([10,20,30]);R.bakeRotationEuler(c,()=>q);q[0]=100;assert.notEqual(c.camera.keys.rotation[0].value[0],100);
});
