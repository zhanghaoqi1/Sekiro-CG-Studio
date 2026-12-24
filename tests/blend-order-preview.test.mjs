import test from 'node:test';
import assert from 'node:assert/strict';
import {newProject,addActor,cloneCut,History,validateProject} from '../editor/core/project.mjs';
import {deleteCut,moveCut,createBlankCut,numberCuts} from '../editor/core/cut-edit.mjs';
import {evaluateActor,evaluateCamera,prioritizePreview} from '../editor/core/evaluate.mjs';
import {dofPreviewSettings} from '../editor/core/native-dof.mjs';
import {addAction} from '../editor/core/cg-motion-import.mjs';
import {resolveActorClip} from '../editor/core/action-retiming.mjs';
function fixture(){
 const p=newProject(),c=p.cuts[0];
 for(const [id,x] of [['a',0],['b',10],['c',20]]){
  const row=[x,0,0,0,0,0,1,1,1,1,0,x,0,0,x?1:0,0,x?0:1,1+x/10,1,1];
  p.assets[id]={id,skeleton:{names:['root','neck'],parents:[-1,0],referencePose:[row.slice(0,10),row.slice(10)]},animation:{samples:Array(81).fill(row).flat(),frames:81,fps:30}};
 }
 const actor=addActor(p,'a','c0000_0000'),b=c.actors[actor.id];b.end=80;
 const next=addAction(p,c.id,actor.id,'b',60);
 return {p,c,actor,b,next,at:f=>evaluateActor(p,c,actor,f)};
}
test('two actions ease between endpoints with normalized slerp, position, scale and aligned first root',()=>{
 const {p,b,at,next}=fixture();validateProject(p);assert.equal(next.offset[0],-10);assert.equal(b.end,80);
 assert.equal(at(60)[11],0);assert.equal(at(65)[11],1.5625);assert.equal(at(70)[11],5);
 assert.ok(Math.abs(at(70)[14]-Math.SQRT1_2)<1e-6);assert.equal(at(70)[17],1.5);assert.equal(at(80)[11],10);
 assert.equal(at(70)[0],0);assert.equal(at(150)[11],10);
});
test('inset returns to long clip, even with three layers',()=>{
 const {p,c,b,actor,next,at}=fixture();b.end=150;next.end=100;
 assert.equal(at(60)[11],0);assert.equal(at(80)[11],10);assert.equal(at(90)[11],5);
 assert.equal(at(100)[11],0);assert.equal(resolveActorClip(b,110),b);
 addAction(p,c.id,actor.id,'c',70).end=90;assert.equal(at(80)[11],20);
 assert.equal(at(90)[11],5);assert.equal(at(140)[11],0);
});
test('drag before primary uses earliest action, holds its endpoint, butt edit switches immediately',()=>{
 const {b,next,at}=fixture();b.start=40;next.start=5;next.end=30;
 assert.equal(at(0)[11],10);assert.equal(at(38)[11],10);next.end=40;assert.equal(at(40)[11],0);
});
test('renumbering moves the original content and provenance; note survives undo, creation and deletion',()=>{
 const p=newProject(),first=p.cuts[0];first.nativeCutIndex=7;first.name='旧镜头';numberCuts(p);createBlankCut(p);cloneCut(p,first.id);
 const h=new History(p);h.edit(q=>moveCut(q,first.id,2));
 assert.deepEqual(h.value.cuts.map(c=>c.name),['cut0010','cut0020','cut0030']);
 assert.equal(h.value.cuts[2].nativeCutIndex,7);assert.equal(h.value.cuts[2].note,'旧镜头');assert.equal(h.value.cuts[2].id,first.id);
 h.undo();assert.equal(h.value.cuts[0].id,first.id);h.redo();deleteCut(h.value,h.value.cuts[0].id);assert.equal(h.value.cuts[1].name,'cut0020');
});
test('paired overlays leave focus alone and honor most recent blur edit from all three inspectors',()=>{
 const c=newProject().cuts[0],r=c.camera,cam={...structuredClone(r),lookPolicy:'destination'},focus={focus:[1,2,3],start:5,end:100,blur:0,keys:{blur:[]}};
 r.clips=[{start:0,end:150,camera:cam}];r.focusClips=[focus];r.previewDofMode='manual';r.blur=98;
 assert.equal(evaluateCamera(c,8).blur,98);
 for(const lane of [cam,focus,r,cam])for(const value of [0,44,99]){
  lane.keys.blur=[{frame:8,value}];prioritizePreview(r,lane);const k=evaluateCamera(c,8);
  assert.deepEqual(k.focus,[1,2,3]);assert.equal(k.blur,value);assert.equal(dofPreviewSettings(k).aperture,value/100*.00026);
 }
});

import {sourceTrimPlan,trimActionSource,actorSourceFrame,shiftActionKeys} from '../editor/core/action-retiming.mjs';
test('source trim pins timeline out-point, restores head, moving never changes source',()=>{
 const {p,b}=fixture(),anim=p.assets.a.animation;
 b.start=10;trimActionSource(b,sourceTrimPlan(b,20,150,anim,30));
 assert.deepEqual([b.start,b.sourceStart,b.end],[30,20,80]);
 trimActionSource(b,sourceTrimPlan(b,-5,150,anim,30));
 assert.deepEqual([b.start,b.sourceStart,b.end],[25,15,80]);
 shiftActionKeys(b,12);b.start+=12;b.end+=12;assert.equal(actorSourceFrame(b,37,30,30),15);
 trimActionSource(b,sourceTrimPlan(b,-40,150,anim,30));assert.equal(b.sourceStart,0);assert.equal(b.end,92);
});
test('trim matches fractional Bezier integral, preserves keyed transforms, moving and undo',()=>{
 const {p,b,actor}=fixture();b.speedKeys=[{frame:0,value:0.5,mode:'bezier',bezier:{0:[.2,1.1,.8,.9]}},{frame:60,value:1}];b.keys.offset=[{frame:5,value:[1,2,3]}];
 const before=structuredClone(b),h=new History(p);
 h.edit(q=>{const track=q.cuts[0].actors[actor.id];trimActionSource(track,sourceTrimPlan(track,20,150,{fps:60,frames:500},30))});
 const changed=h.value.cuts[0].actors[actor.id];assert.equal(changed.keys.offset[0].frame,5);assert.equal(changed.speedKeys[0].frame,0);
 for(let f=20;f<=80;f++)assert.ok(Math.abs(actorSourceFrame(changed,f,60,30)-actorSourceFrame(before,f,60,30))<1e-6);
 h.undo();assert.deepEqual(h.value.cuts[0].actors[actor.id],before);
});
