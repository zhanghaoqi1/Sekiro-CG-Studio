import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newProject,addActor,History} from '../editor/core/project.mjs';
import {evaluateCamera,rotateVector} from '../editor/core/evaluate.mjs';
import * as motions from '../editor/core/camera-motions.mjs';

const shot=(x=0)=>({position:[x,3,-10],rotation:[0,0,0,1],focus:[x,2,0],fovH:50,blur:20});
const trs=(x,y=0)=>[x,y,0,0,0,0,1,1,1,1];
function fixture(){
 const p=newProject();p.assets.rig={id:'rig',skeleton:{names:['root','head'],parents:[-1,0],referencePose:[trs(0),trs(0,2)]},animation:{fps:30,frames:3,samples:[...trs(0),...trs(0,2),...trs(2),...trs(0,2),...trs(4),...trs(0,2)]}};
 const actor=addActor(p,'rig','c1000_0000');p.cuts[0].camera= {...shot(),focusTarget:{actorId:actor.id,boneIndex:1},keys:{}};
 return {p,c:p.cuts[0],id:actor.id};
}
const close=(a,b)=>a.forEach((v,i)=>assert.ok(Math.abs(v-b[i])<1e-9,`${a} != ${b}`));

test('two-point replaces inclusive interior keys and includes off-grid end without changing metadata outside',()=>{
 const {c}=fixture();const outside={frame:0,value:[9,9,9],mode:'hold',note:{x:1}};
 c.camera.keys.position=[outside,{frame:3,value:[99,99,99],mode:'bezier'},{frame:10,value:[8,8,8],note:'keep'}];
 c.camera.keys.extra=[{frame:2,value:123}];const extra=c.camera.keys.extra;
 const result=motions.applyTwoPointCamera(c,{start:1,end:8,step:3,from:shot(0),to:shot(7),easing:'linear'});
 assert.deepEqual(result.frames,[1,4,7,8]);assert.equal(result.count,4);
 assert.deepEqual(c.camera.keys.position.map(k=>k.frame),[0,1,4,7,8,10]);
 assert.strictEqual(c.camera.keys.position[0],outside);assert.strictEqual(c.camera.keys.extra,extra);
 close(evaluateCamera(c,4).position,[3,3,-10]);assert.equal(c.camera.focusTarget,null);
});

test('two-point easing, numeric channels and shortest quaternion arc are evaluated in the camera',()=>{
 for(const [easing,want] of [['linear',2],['smooth',1.25],['easeIn',.5],['easeOut',3.5]]){
  const {c}=fixture(),from=shot(),to={...shot(8),rotation:[0,-Math.SQRT1_2,0,-Math.SQRT1_2],fovH:90,blur:60};
  motions.applyTwoPointCamera(c,{start:0,end:4,from,to,easing});
  const camera=evaluateCamera(c,1);close(camera.position,[want,3,-10]);close(camera.focus,[want,2,0]);
  assert.ok(Math.abs(camera.fovH-(50+want*5))<1e-9);assert.ok(Math.abs(camera.blur-(20+want*5))<1e-9);
  close(camera.rotation,[0,Math.sin(Math.PI/4*want/8),0,Math.cos(Math.PI/4*want/8)]);
 }
});

test('stamp accepts preset without blur and creates an independent single-frame shot',()=>{
 const {c}=fixture(),s=shot(7);delete s.blur;const result=motions.stampCameraShot(c,c.duration,s);
 assert.equal(result.count,1);close(evaluateCamera(c,c.duration).position,[7,3,-10]);assert.equal(c.camera.blur,20);
 s.position[0]=999;assert.equal(c.camera.keys.position[0].value[0],7);
});

test('auto aim samples original moving camera and animated head without editing actors or camera position',()=>{
 const {p,c,id}=fixture();c.camera.keys.position=[{frame:0,value:[0,3,-10],mode:'linear'},{frame:2,value:[2,3,-10]}];
 const before=structuredClone(p),positions=c.camera.keys.position;
 motions.applyAutoAim(p,c,{actorId:id,region:'bone',boneIndex:1,start:0,end:2});
 assert.strictEqual(c.camera.keys.position,positions);assert.deepEqual(p.assets,before.assets);assert.deepEqual(c.actors,before.cuts[0].actors);
 close(evaluateCamera(c,1).focus,[2,2,0]);
 const view=evaluateCamera(c,1),forward=rotateVector([0,0,-1],view.rotation),direction=[1,-1,10],length=Math.hypot(...direction);
 close(forward,direction.map(v=>v/length));assert.equal(c.camera.focusTarget,null);
});

test('auto aim supports a single frame and independently selected focus or rotation',()=>{
 const {p,c,id}=fixture(),rotation=c.camera.rotation;
 motions.applyAutoAim(p,c,{actorId:id,region:'bone',boneIndex:1,start:1,end:1,aim:false,focus:true});
 assert.equal(c.camera.keys.rotation,undefined);assert.strictEqual(c.camera.rotation,rotation);close(evaluateCamera(c,1).focus,[2,2,0]);
 const before=c.camera.keys.focus;c.camera.focusTarget={actorId:id};
 motions.applyAutoAim(p,c,{actorId:id,region:'bone',boneIndex:1,start:0,end:2,aim:true,focus:false});
 assert.strictEqual(c.camera.keys.focus,before);assert.deepEqual(c.camera.focusTarget,{actorId:id});
});

test('rack focus blends two moving actor targets each frame while preserving camera transform',()=>{
 const {p,c,id}=fixture(),other=addActor(p,'rig','c1000_0001');c.actors[other.id].offset=[10,0,0];
 c.camera.keys.position=[{frame:0,value:[0,3,-10]},{frame:2,value:[2,3,-10]}];
 const before=structuredClone(p),position=c.camera.keys.position;
 const result=motions.applyRackFocus(p,c,{fromTarget:{actorId:id,region:'bone',boneIndex:1},toTarget:{actorId:other.id,region:'bone',boneIndex:1},start:0,end:2,easing:'linear',previewBlur:40});
 close(evaluateCamera(c,0).focus,[0,2,0]);close(evaluateCamera(c,1).focus,[7,2,0]);close(evaluateCamera(c,2).focus,[14,2,0]);
 assert.strictEqual(c.camera.keys.position,position);assert.equal(c.camera.keys.rotation,undefined);assert.deepEqual(c.camera.rotation,before.cuts[0].camera.rotation);
 assert.deepEqual(p.assets,before.assets);assert.deepEqual(c.actors,before.cuts[0].actors);assert.equal(c.camera.focusTarget,null);
 assert.equal(evaluateCamera(c,1).blur,40);assert.ok(result.warnings.some(w=>/preview|预览/i.test(w)));
});

test('rack focus can omit preview blur and leaves its track unchanged',()=>{
 const {p,c,id}=fixture();c.camera.keys.blur=[{frame:0,value:12}];const blur=c.camera.keys.blur;
 motions.applyRackFocus(p,c,{fromTarget:{actorId:id},toTarget:{actorId:id},start:0,end:2,previewBlur:null});
 assert.strictEqual(c.camera.keys.blur,blur);
});

test('each operation forms one complete History undo and redo transaction',()=>{
 for(const operation of [c=>motions.stampCameraShot(c,1,shot(5)),c=>motions.applyTwoPointCamera(c,{start:0,end:2,from:shot(),to:shot(2)}),
  (c,p,id)=>motions.applyAutoAim(p,c,{actorId:id,start:0,end:2}),
  (c,p,id)=>motions.applyRackFocus(p,c,{fromTarget:{actorId:id},toTarget:{actorId:id},start:0,end:2})]){
  const {p,id}=fixture(),before=structuredClone(p),h=new History(p);h.edit(next=>operation(next.cuts[0],next,id));
  assert.equal(h.past.length,1);const after=structuredClone(h.value);assert.deepEqual(h.undo(),before);assert.deepEqual(h.redo(),after);
 }
});

test('invalid motion requests reject before any channel or metadata is mutated',()=>{
 const options=[{start:-1},{end:151},{start:.5},{end:Infinity},{end:0},{step:0},{step:1.5},{easing:'unknown'},
  {from:{...shot(),position:[0,0]}},{to:{...shot(),rotation:[0,0,0,0]}},{to:{...shot(),rotation:[0,2,0,0]}},{to:{...shot(),blur:NaN}},{to:{...shot(),fovH:180}}];
 for(const patch of options){const {c}=fixture(),before=structuredClone(c);assert.throws(()=>motions.applyTwoPointCamera(c,{start:0,end:2,from:shot(),to:shot(2),...patch}));assert.deepEqual(c,before)}
 const {c}=fixture();c.duration=100000;const before=structuredClone(c);assert.throws(()=>motions.applyTwoPointCamera(c,{start:0,end:100000,from:shot(),to:shot()}),/100000/);assert.deepEqual(c,before);
});

test('a later invalid animated target rejects an entire staged aim without partial edits',()=>{
 const {p,c,id}=fixture();p.assets.rig.animation.samples[40]=NaN;const before=structuredClone(p);
 assert.throws(()=>motions.applyAutoAim(p,c,{actorId:id,start:0,end:2}));assert.deepEqual(p,before);
});

test('invalid warning payload cannot fail after a shot has already mutated the camera',()=>{
 const {c}=fixture(),before=structuredClone(c);
 assert.throws(()=>motions.stampCameraShot(c,1,{...shot(),warnings:{invalid:true}}));assert.deepEqual(c,before);
});

test('invalid auto aim and rack focus selections are atomic, including a missing second actor',()=>{
 const {p,c,id}=fixture(),before=structuredClone(p);
 const calls=[()=>motions.applyAutoAim(p,c,{actorId:id,start:0,end:1,aim:false,focus:false}),
  ()=>motions.applyAutoAim(p,c,{actorId:'missing',start:0,end:1}),
  ()=>motions.applyAutoAim(p,c,{actorId:id,boneIndex:999,start:0,end:1}),
  ()=>motions.applyRackFocus(p,c,{fromTarget:{actorId:id},toTarget:{actorId:'missing'},start:0,end:2}),
  ()=>motions.applyRackFocus(p,c,{fromTarget:{actorId:id},toTarget:{actorId:id},start:0,end:0}),
  ()=>motions.applyRackFocus(p,c,{fromTarget:{actorId:id},toTarget:{actorId:id},start:0,end:2,previewBlur:-1})];
 for(const call of calls){assert.throws(call);assert.deepEqual(p,before)}
});

test('unavailable camera preview rejects every assistant atomically with an actionable Chinese error',()=>{
 const {p,c,id}=fixture();c.camera.previewUnavailable=true;const before=structuredClone(p);
 const calls=[()=>motions.stampCameraShot(c,1,shot()),
  ()=>motions.applyTwoPointCamera(c,{start:0,end:2,from:shot(),to:shot(2)}),
  ()=>motions.applyAutoAim(p,c,{actorId:id,start:0,end:2}),
  ()=>motions.applyRackFocus(p,c,{fromTarget:{actorId:id},toTarget:{actorId:id},start:0,end:2})];
 for(const call of calls){assert.throws(call,/摄像机.*预览.*不可用/);assert.deepEqual(p,before)}
});

test('auto aim uses evaluated spatial path before inside and after its interval',async()=>{
 const {createCameraPath}=await import('../editor/core/camera-path.mjs');const {p,c,id}=fixture();c.camera.path=createCameraPath([[-3,2,-5],[4,3,-7]],{start:1,end:2});const route=structuredClone(c.camera.path);
 motions.applyAutoAim(p,c,{actorId:id,region:'bone',boneIndex:1,start:0,end:3,aim:true,focus:true});
 for(let f=0;f<=3;f++){const k=evaluateCamera(c,f),direction=k.focus.map((v,i)=>v-k.position[i]),length=Math.hypot(...direction);close(rotateVector([0,0,-1],k.rotation),direction.map(v=>v/length))}
 assert.deepEqual(c.camera.path,route);
});
