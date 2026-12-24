import test from 'node:test';
import assert from 'node:assert/strict';
import {stampCameraShot,applyTwoPointCamera} from '../editor/core/camera-motions.mjs';
import {editableCameraKeys,tidyCameraKeys} from '../editor/core/curves.mjs';
import {evaluateCamera} from '../editor/core/evaluate.mjs';
import {setCutDuration} from '../editor/core/timeline.mjs';
import {splitShotClip} from '../editor/core/shot-clips.mjs';
const shot={position:[1,0,0],rotation:[0,0,0,1],focus:[0,0,0],blur:0,fovH:45};
function fixture(){
 const position=[-4,-2,0,1,2.5,3,4,5,6].map(frame=>({frame,value:[frame,0,0],mode:'hold',...(frame<0?{contextOnly:true}:{}),...(frame===2.5?{fractionalTiming:true}:{})}));
 return {name:'cut0040',duration:6,camera:{...shot,keys:{position}}};
}
test('trim and split restrict selectable keys without losing interpolation data',()=>{
 const c=fixture(),keys=c.camera.keys.position,original=structuredClone(keys);
 setCutDuration(c,4);
 const selected=()=>editableCameraKeys(c,'position',keys).map(k=>k.frame);
 assert.deepEqual(selected(),[0,1,3,4]);
 splitShotClip(c,{kind:'camera'},3);
 assert.deepEqual(selected(),[0,1,3]);assert.deepEqual(keys,original);
});
test('camera helper writes preserve marked context and report malformed times atomically',()=>{
 const c=fixture(),original=structuredClone(c.camera.keys.position);
 stampCameraShot(c,1,shot);applyTwoPointCamera(c,{start:0,end:2,from:shot,to:shot});
 const outside=k=>k.frame<0||k.frame>2;
 assert.deepEqual(c.camera.keys.position.filter(outside),original.filter(outside));
 delete c.camera.keys.position[0].contextOnly;
 const before=structuredClone(c);
 assert.throws(()=>stampCameraShot(c,1,shot),/cut0040.*位置.*-4/);assert.deepEqual(c,before);
});
test('optional tidy preserves strict neighbours, hold endpoints and disabled tracks',()=>{
 const c=fixture();setCutDuration(c,4);
 const before=structuredClone(c),plan=tidyCameraKeys(c);
 assert.deepEqual(c,before);assert.equal(plan.removed,2);
 Object.assign(c.camera.keys,plan.tracks);
 for(let f=0;f<=4;f+=.125)assert.deepEqual(evaluateCamera(c,f).position,evaluateCamera(before,f).position);
 before.camera.baseClipEnabled=false;assert.equal(tidyCameraKeys(before).removed,0);
});
