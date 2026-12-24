import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newProject,History,validateProject,serializeProject} from '../editor/core/project.mjs';
import {evaluateCamera} from '../editor/core/evaluate.mjs';
import {createCameraPath} from '../editor/core/camera-path.mjs';
import {bakeCameraPath,translateCameraPath} from '../editor/core/camera-path-edit.mjs';
import {setCutDuration} from '../editor/core/timeline.mjs';
import {stampCameraShot} from '../editor/core/camera-motions.mjs';
const fixture=()=>{const p=newProject(),c=p.cuts[0];c.camera.path=createCameraPath([[0,1,0],[10,1,0]],{start:10,end:110});c.camera.path.progress=[{frame:10,value:0,mode:'linear'},{frame:110,value:1,mode:'linear'}];return {p,c}};
test('camera evaluator uses independent arc progress only inside active interval',()=>{const {c}=fixture();assert.deepEqual(evaluateCamera(c,0).position,c.camera.position);assert.ok(Math.abs(evaluateCamera(c,60).position[0]-5)<.001);c.camera.path.progress.splice(1,0,{frame:60,value:.2,mode:'hold'});assert.ok(Math.abs(evaluateCamera(c,90).position[0]-2)<.001);assert.deepEqual(evaluateCamera(c,120).position,c.camera.position);assert.deepEqual(evaluateCamera(c,60).rotation,c.camera.rotation)});
test('path survives serialization, cloning, history and duration trimming',()=>{const {p}=fixture(),h=new History(p);h.edit(d=>d.cuts[0].camera.path.points[0].position[0]=3);h.undo();assert.equal(h.value.cuts[0].camera.path.points[0].position[0],0);h.redo();assert.equal(JSON.parse(serializeProject(h.value)).cuts[0].camera.path.points[0].position[0],3);setCutDuration(h.value.cuts[0],5);assert.equal(h.value.cuts[0].camera.path.end,110);assert.equal(validateProject(h.value),true);assert.throws(()=>{h.edit(d=>d.cuts[0].camera.path.end=9)});});
test('baking matches evaluated camera every integer frame and retains editable source',()=>{const {c}=fixture(),want=Array.from({length:151},(_,i)=>evaluateCamera(c,i).position);bakeCameraPath(c);assert.equal(c.camera.path.enabled,false);for(let i=0;i<=150;i++)assert.deepEqual(evaluateCamera(c,i).position,want[i]);assert.equal(c.camera.path.points.length,2)});
test('world translation preserves handles and helper rejects dormant writes atomically',()=>{const {c}=fixture(),handles=structuredClone(c.camera.path.points.map(p=>p.out));translateCameraPath(c.camera,[4,2,-8]);assert.deepEqual(c.camera.path.points[0].position,[4,3,-8]);assert.deepEqual(c.camera.path.points.map(p=>p.out),handles);const old=JSON.stringify(c);assert.throws(()=>stampCameraShot(c,0,evaluateCamera(c,0)),/路径/);assert.equal(JSON.stringify(c),old)});

test('real native export input matches independent progress and curved geometry',async()=>{
 const fs=await import('node:fs/promises'),os=await import('node:os'),path=await import('node:path');
 const {bakeProject}=await import('../scripts/bake.mjs');const {p,c}=fixture();c.camera.path.points[0].mode='free';c.camera.path.points[0].out=[2,4,3];c.camera.path.progress.splice(1,0,{frame:60,value:.3,mode:'hold'});
 const expected=Array.from({length:151},(_,f)=>evaluateCamera(c,f).position),folder=await fs.mkdtemp(path.join(os.tmpdir(),'cg-path-bake-'));
 try{const output=JSON.parse(await fs.readFile(await bakeProject(p,folder),'utf8'));assert.deepEqual(output.cuts[0].camera.map(k=>k.slice(0,3)),expected)}finally{await fs.rm(folder,{recursive:true,force:true})}
});
