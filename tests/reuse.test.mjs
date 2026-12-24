import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newProject,addActor,validateProject} from '../editor/core/project.mjs';
import {copyClip,pasteClip} from '../editor/core/clip-transfer.mjs';
import {copyTimelineGroup,pasteTimelineGroup} from '../editor/core/clip-group.mjs';
import {evaluateActor,evaluateCamera,cameraEditTarget,editableShotPosition,setKey} from '../editor/core/evaluate.mjs';
import {actionVisible,resolveActorClip} from '../editor/core/action-retiming.mjs';
import {worldMatrices} from '../editor/core/kinematics.mjs';
import {createCameraPath} from '../editor/core/camera-path.mjs';
const trs=x=>[x,0,0,0,0,0,1,1,1,1];
function fixture(source=false){
 const p=newProject(),c=p.cuts[0];
 const skeleton=source?{names:['c0000_0091','c0000_0091_Head','c0000_0091_Hand'],parents:[-1,0,1],referencePose:[trs(1),trs(2),trs(3)]}:
 {names:['Master','Hand','Head'],parents:[-1,0,0],referencePose:[trs(0),trs(0),trs(0)]};
 p.assets.a={id:'a',skeleton};
 const a=addActor(p,'a',source?'c0000_0091':'c0000_0000');
 return {p,c,a,sourceClip:()=>copyClip(p,c.id,{kind:'actor',id:a.id})}
}
test('different native instance and bone order reuse a single actor without editing destination skeleton',()=>{
 const {p,c,a}=fixture(),sk=structuredClone(p.assets.a.skeleton),src=fixture(true);
 const r=pasteClip(p,c.id,src.sourceClip(),{frame:3});
 assert.equal(r.actorId,a.id);assert.equal(p.actors.length,1);assert.deepEqual(p.assets.a.skeleton,sk);
 const cut=p.cuts[0],track=cut.actors[a.id];track.end=2;
 const pose=evaluateActor(p,cut,a,5),worlds=worldMatrices(sk,pose);
 assert.deepEqual(worlds.map(m=>m.elements[12]),[1,6,3]);
 const saved=JSON.parse(JSON.stringify(p));validateProject(saved);
 const next=fixture(),again=copyClip(saved,c.id,{kind:'actor',id:a.id,clipId:r.clipId});
 pasteClip(next.p,next.c.id,again,{frame:3});next.p.cuts[0].actors[next.a.id].end=2;
 assert.deepEqual(evaluateActor(next.p,next.p.cuts[0],next.a,5),pose);
});
test('camera-first batch routes its bone focus and motion into the same chosen actor',()=>{
 const {p,c,a}=fixture(),src=fixture(true),b=addActor(p,'a','c0000_0002');
 src.c.camera.focusTarget={actorId:src.a.id,boneIndex:1};
 const payload=copyTimelineGroup(src.p,src.c.id,[{kind:'camera'},{kind:'actor',id:src.a.id}]);
 const before=JSON.stringify(p);
 assert.throws(()=>pasteTimelineGroup(p,c.id,payload),/多个/);assert.equal(JSON.stringify(p),before);
 pasteTimelineGroup(p,c.id,payload,{targetActorId:b.id});
 assert.equal(p.actors.length,2);assert.equal(p.cuts[0].actors[a.id].clips,undefined);
 assert.equal(p.cuts[0].actors[b.id].clips.length,1);
 assert.deepEqual(evaluateCamera(p.cuts[0],1).focusTarget,{actorId:b.id,boneIndex:2});
});
test('incompatible actor does not duplicate or alter the project',()=>{
 const {p,c}=fixture(),src=fixture(true);
 src.p.assets.a.skeleton.names[1]='Unrelated';
 const before=JSON.stringify(p);assert.throws(()=>pasteClip(p,c.id,src.sourceClip()),/骨架/);assert.equal(JSON.stringify(p),before);
});
test('frame-sensitive handles select topmost camera and separate focus, falling back to embedded focus',()=>{
 const {c}=fixture(),root=c.camera;
 const first=structuredClone(root),last=structuredClone(root);
 root.clips=[{id:'one',start:20,end:70,camera:first},{id:'two',start:25,end:60,camera:last}];
 root.focusClips=[{id:'focus',start:21,end:29,keys:{},focus:[1,2,3]}];
 for(const [t,key,owner] of [[10,'position',root],[23,'position',first],[25,'focus',root.focusClips[0]],[30,'focus',last],[34,'fovH',last],[69,'focus',first]]){
  const target=cameraEditTarget(c,t,key).camera;assert.equal(target,owner);
  const value=key==='fovH'?60:[t,t,t];target.keys[key]=setKey(target.keys[key],t,value);assert.deepEqual(evaluateCamera(c,t)[key],value);
 }
});
test('manually editing a pasted path preserves surrounding frames and original path controls',()=>{
 const {c}=fixture(),camera=structuredClone(c.camera);
 camera.path=createCameraPath([[1,1,0],[10,1,0]],{start:10,end:45});
 c.camera.clips=[{id:'shot',start:5,end:60,camera}];
 const want=Array.from({length:61},(_,i)=>evaluateCamera(c,i).position);
 const editable=editableShotPosition(c,32);
 assert.equal(editable.path.enabled,false);assert.equal(editable.path.points.length,2);
 editable.keys.position=setKey(editable.keys.position,32,[8,9,10]);
 want[32]=[8,9,10];assert.deepEqual(want.map((_,i)=>evaluateCamera(c,i).position),want);
});
test('hide follows playback rate, source trim and clip boundary, and resets on the next action',()=>{
 const {p,c,a}=fixture(),b=c.actors[a.id];p.assets.a.animation={frames:61,fps:30};
 Object.assign(b,{start:0,end:80,sourceStart:20,speed:2,hideAfter:true});
 const show=t=>actionVisible(p,resolveActorClip(b,t),t);
 assert.ok(show(20));assert.ok(!show(21));b.loop=true;assert.ok(show(90));
 b.loop=false;b.end=12;assert.ok(!show(12));b.clips=[{...b,start:30,end:60,hideAfter:false}];assert.ok(!show(29));assert.ok(show(30));assert.ok(show(100));
});

import {splitShotClip,resizeShotEntry} from '../editor/core/shot-clips.mjs';
const shot=(c,t)=>{const {position,rotation,fovH,focus,blur}=evaluateCamera(c,t);return {position,rotation,fovH,focus,blur}};
function shotFixture(){
 const p=newProject(),c=p.cuts[0],cam=c.camera;
 cam.keys={
  position:[{frame:0,value:[0,0,0]},{frame:150,value:[15,3,5]}],
  rotationEuler:[{frame:0,value:[0,180,0]},{frame:150,value:[20,360,8]}],
  focus:[{frame:0,value:[1,2,3],mode:'smooth'},{frame:150,value:[13,5,7]}],
  blur:[{frame:0,value:12},{frame:150,value:89}],
  fovH:[{frame:0,value:30},{frame:150,value:72}]
 };
 cam.path=createCameraPath([[0,1,0],[5,10,2],[10,1,0]],{start:12,end:121});
 return {p,c};
}
test('base camera and focus split independently without changing path, lens, Euler turns, focus or blur',()=>{
 const {p,c}=shotFixture(),want=Array.from({length:301},(_,i)=>shot(c,i/2));
 const selected=splitShotClip(c,{kind:'camera'},48);
 assert.deepEqual(want.map((_,i)=>shot(c,i/2)),want);
 splitShotClip(c,{kind:'focus'},63);splitShotClip(c,selected,98);
 validateProject(p);assert.deepEqual(want.map((_,i)=>shot(c,i/2)),want);
 const cam=c.camera;assert.equal(cam.baseCameraRange.end,48);
 assert.equal(cam.baseFocusRange.end,63);
 assert.throws(()=>splitShotClip(c,selected,98),/之间/);
 const tail=cam.clips[1];resizeShotEntry(tail,98,24,'end');resizeShotEntry(tail,105,17,'start');
 assert.deepEqual(shot(c,110),want[220]);assert.equal(tail.end,122);
 const payload=copyClip(p,c.id,{kind:'camera',clipId:tail.id});
 const dst=newProject();
 pasteClip(dst,dst.cuts[0].id,payload,{frame:0});
 const actual=shot(dst.cuts[0],5);for(const key of ['position','rotation','fovH'])assert.deepEqual(actual[key],want[220][key]);
 resizeShotEntry(tail,0,17,'move');validateProject(p);assert.deepEqual(shot(c,5).position,want[220].position);
});
test('pasted camera and focus keep priority and timing after split, moving and undo',()=>{
 const {p,c}=shotFixture(),dst=newProject();
 const a=pasteClip(dst,dst.cuts[0].id,copyClip(p,c.id,{kind:'camera'}),{frame:0});
 const b=pasteClip(dst,dst.cuts[0].id,copyClip(p,c.id,{kind:'focus'}),{frame:0});
 const cut=dst.cuts[0],want=Array.from({length:151},(_,i)=>shot(cut,i));
 splitShotClip(cut,a,60);splitShotClip(cut,b,60);
 assert.deepEqual(want.map((_,i)=>shot(cut,i)),want);
 for(const t of [cut.camera.clips[1],cut.camera.focusClips[1]])resizeShotEntry(t,0,90,'move');
 validateProject(dst);
 assert.deepEqual(shot(cut,14),want[74]);
});
