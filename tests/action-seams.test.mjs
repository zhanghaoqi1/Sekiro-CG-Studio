import test from 'node:test';
import assert from 'node:assert/strict';
import {newProject,addActor,History,validateProject} from '../editor/core/project.mjs';
import {sampleActor,evaluateActor,evaluateCamera,cueCrossings} from '../editor/core/evaluate.mjs';
import {alignSeam,splitAction} from '../editor/core/action-tools.mjs';
import {setCutDuration,moveBaseLane} from '../editor/core/timeline.mjs';
import {bakeProject} from '../scripts/bake.mjs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
function fixture(){
 const p=newProject(),c=p.cuts[0];
 const pose=x=>[x,0,0,0,0,0,1,1,1,1];
 p.assets.a={id:'a',skeleton:{names:['root'],parents:[-1],referencePose:[pose(0)]},animation:{fps:60,frames:120,samples:Array.from({length:120},(_,x)=>pose(x)).flat()}};
 const actor=addActor(p,'a','c1234_0000'),track=c.actors[actor.id];track.end=45;
 const clip={...structuredClone(track),id:'b',start:25,end:104,loop:true,sourceStart:8,offset:[8,0,-5],rotation:[0,Math.SQRT1_2,0,Math.SQRT1_2],speedKeys:[{frame:25,value:.5,mode:'smooth'},{frame:80,value:2}]};
 track.clips=[clip];return {p,c,actor,track,clip};
}
for(const mode of ['position','yaw','both'])test('root seam '+mode+' aligns a trimmed action with original pivot',()=>{
 const {p,track,clip}=fixture(),original=sampleActor(p,clip,clip.start);
 alignSeam(p,track,clip,mode);
 const a=sampleActor(p,track,track.end),b=sampleActor(p,clip,clip.start);
 for(let i=0;i<7;i++)assert.ok(Math.abs(b[i]-(i<3?mode==='yaw'?original:a:mode==='position'?original:a)[i])<1e-7);
});
test('splitting either motion inside an overlap preserves every pose and has independent keys',()=>{
 for(const part of ['first','last']){
  const {p,c,actor,track,clip}=fixture(),at=f=>evaluateActor(p,c,actor,f);
  const before=Array.from({length:151},(_,i)=>at(i));
  const right=splitAction(p,track,part==='first'?track:clip,35);
  for(let i=0;i<=150;i++)assert.ok(before[i].every((x,k)=>Math.abs(x-at(i)[k])<1e-7));
  if(part==='last'){right.speedKeys[0].value=7;assert.equal(clip.speedKeys[0].value,.5)}
  validateProject(p);
 }
});
test('duration changes never remove, trim or stretch authored data; outside camera, audio and actor stay dormant',async()=>{
 const {p,c,actor,track}=fixture();
 c.events=[{id:'a',kind:'sound',start:20,duration:100},{id:'b',kind:'fx',start:30,duration:10}];
 const cam=structuredClone(c.camera);cam.position=[100,0,0];c.camera.clips=[{id:'cam',start:30,end:100,camera:cam}];
 const before=structuredClone(c);setCutDuration(c,30);validateProject(p);
 assert.deepEqual(c.actors,before.actors);assert.deepEqual(c.events,before.events);assert.equal(c.camera.clips[0].end,100);
 assert.equal(evaluateCamera(c,30).position[0],0);assert.deepEqual(cueCrossings(c,0,30).map(x=>x.id),['a']);
 const other=addActor(p,'a','c1235_0000');c.actors[other.id].start=30;c.actors[other.id].end=150;
 const folder=await fs.mkdtemp(path.join(os.tmpdir(),'cg-seam-'));
 try{
  const baked=JSON.parse(await fs.readFile(await bakeProject(p,folder)));
  assert.equal(baked.cuts[0].actors.length,1);assert.equal(baked.cuts[0].actors[0].actorId,actor.id);
  assert.equal(baked.cuts[0].camera.length,31);
 }finally{await fs.rm(folder,{recursive:true,force:true})}
 setCutDuration(c,200);assert.equal(track.end,45);assert.equal(evaluateCamera(c,30).position[0],100);assert.equal(c.camera.baseCameraRange.end,150);
});
test('base camera and focus move independently past shot end, and undo together',()=>{
 const {p,c}=fixture();c.camera.keys={position:[{frame:0,value:[1,2,3]}],focus:[{frame:0,value:[0,0,0]}]};
 const h=new History(p);
 h.edit(d=>{moveBaseLane(d.cuts[0],'camera',50,150,'move');moveBaseLane(d.cuts[0],'focus',90,150,'move')});
 assert.equal(h.value.cuts[0].duration,150);assert.equal(h.value.cuts[0].camera.keys.position[0].frame,50);assert.equal(h.value.cuts[0].camera.keys.focus[0].frame,90);h.undo();assert.deepEqual(h.value,p);
});
