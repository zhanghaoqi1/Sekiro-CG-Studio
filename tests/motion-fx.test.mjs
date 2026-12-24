import test from 'node:test';
import assert from 'node:assert/strict';
import {newProject,validateProject} from '../editor/core/project.mjs';
import {renderedCamera} from '../editor/core/motion-fx.mjs';
import {evaluateCamera} from '../editor/core/evaluate.mjs';
import {bakeProject} from '../scripts/bake.mjs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
function scene(){
 const p=newProject(),c=p.cuts[0];
 c.camera.motionFX=['sway','shake'].map((kind,i)=>({id:kind,enabled:true,kind,start:i?30:10,end:i?48:100,strength:40,speed:1,seed:42+i,envelope:i?'hit':'ease'}));
 return p
}
test('FX boundaries, stable replay and bypass',()=>{
 const p=scene(),c=p.cuts[0];validateProject(p);
 for(const f of [0,10,100,150])assert.deepEqual(renderedCamera(c,f),evaluateCamera(c,f));
 for(const f of [11,25,31,32.5,49,97]){
  const k=renderedCamera(c,f);assert.notDeepEqual(k.position,evaluateCamera(c,f).position);
  assert.deepEqual(renderedCamera(structuredClone(c),f),k);assert.ok(Math.abs(Math.hypot(...k.rotation)-1)<1e-8)
 }
 c.camera.motionFX[0].enabled=false;c.camera.motionFX[1].strength=0;
 assert.deepEqual(renderedCamera(c,32),evaluateCamera(c,32));
 c.camera.motionFX[0].end=4;assert.throws(()=>validateProject(p))
});
test('FX overlay and baked poses agree, lens and focus untouched',async()=>{
 const p=scene(),c=p.cuts[0],dir=await fs.mkdtemp(path.join(os.tmpdir(),'cgfx-'));
 const copy=structuredClone(c.camera);delete copy.motionFX;copy.position=[2,4,6];
 c.camera.clips=[{start:20,end:60,camera:copy}];
 const original=structuredClone(c.camera);
 const b=JSON.parse(await fs.readFile(await bakeProject(p,dir),'utf8')).cuts[0];
 for(let i=0;i<=c.duration;i++){
  const k=renderedCamera(c,i,p.fps),base=evaluateCamera(c,i);
  assert.deepEqual(b.camera[i],[...k.position,...k.rotation,1,1,1]);assert.deepEqual(b.focus[i],base.focus);assert.equal(b.fov[i],base.fovH)
 }
 assert.deepEqual(c.camera,original);assert.ok(Math.abs(b.camera[32][0]-2)<.1)
});
