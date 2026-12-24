import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {fitViewportFrame} from '../editor/core/viewport-frame.mjs';
import {FreeView} from '../editor/free-view.mjs';
import {Viewport} from '../editor/viewport.mjs';
test('rotation target attaches a local rotate gizmo with renderer camera pose',()=>{
 const v=Object.create(Viewport.prototype),calls=[];Object.assign(v,{free:true,proxy:new T.Object3D(),camera:new T.PerspectiveCamera(),gizmo:{detach(){},setMode(m){calls.push(m)},setSpace(s){calls.push(s)},attach(p){this.object=p}}});v.camera.position.set(1,2,3);v.camera.rotation.set(.1,.3,.5);v.selectCameraTarget('rotation');assert.deepEqual(calls,['rotate','local']);assert.ok(v.proxy.quaternion.angleTo(v.camera.quaternion)<1e-7);assert.deepEqual(v.proxy.position.toArray(),[1,2,3]);
});
test('adopt shot copies lens and pose without writing project and roll survives orbit update',()=>{
 const {camera,controls,f}=setup(),v=Object.create(Viewport.prototype),shot=new T.PerspectiveCamera(60,16/9);shot.position.set(2,4,6);shot.rotation.set(.2,.4,.7,'YXZ');const project={sentinel:123};Object.assign(v,{project,camera:shot,freeCamera:camera,controls,fly:f,setFree(value){this.free=value}});v.adoptShotView();assert.deepEqual(camera.position.toArray(),shot.position.toArray());assert.ok(camera.quaternion.angleTo(shot.quaternion)<1e-7);assert.equal(camera.fov,60);assert.equal(project.sentinel,123);f.beforeOrbit();camera.lookAt(controls.target);f.afterOrbit();assert.ok(camera.quaternion.angleTo(shot.quaternion)<1e-7);
});
test('frame is exactly 16:9 inside available region below toolbar',()=>{
 for(const [w,h,top] of [[1000,700,85],[400,900,140],[1920,1080,0]]){
  const r=fitViewportFrame(w,h,top);assert.equal(r.width/r.height,16/9);assert.ok(r.y>=top);assert.ok(r.x>=0);assert.ok(r.x+r.width<=w+.00001);assert.ok(r.y+r.height<=h+.00001);
 }
});
function setup(){const camera=new T.PerspectiveCamera(),controls={target:new T.Vector3(0,0,-4),enabled:true,enableDamping:true,update(){}};const f=new FreeView({camera,controls,canStart:()=>true});return {camera,controls,f}}
test('map-scale default and Ctrl precision use separate rates, with Ctrl taking priority',()=>{
 const {camera,f}=setup();assert.equal(f.speed,20);f.start();f.keys.add('KeyW');f.step(.05);assert.equal(camera.position.z,-1);
 f.keys.add('ControlRight');f.step(.05);assert.ok(Math.abs(camera.position.z+1.1)<1e-10);f.keys.add('ShiftLeft');f.step(.05);assert.ok(Math.abs(camera.position.z+1.2)<1e-10);
 f.keys.delete('ControlRight');f.step(.05);assert.ok(Math.abs(camera.position.z+5.2)<1e-10);
});
test('Ctrl held before right mouse is seeded and clearing it restores normal speed',()=>{
 const win=new EventTarget(),doc=new EventTarget();doc.defaultView=win;doc.querySelector=()=>null;const canvas=new EventTarget();canvas.ownerDocument=doc;canvas.setPointerCapture=()=>{};canvas.hasPointerCapture=()=>false;
 const previous=globalThis.document;globalThis.document=doc;
 try{const {camera,controls}=setup(),f=new FreeView({camera,controls,canvas});const down=new Event('pointerdown',{cancelable:true});Object.assign(down,{button:2,pointerId:1,ctrlKey:true,shiftKey:true});canvas.dispatchEvent(down);f.keys.add('KeyW');f.step(.05);assert.ok(Math.abs(camera.position.z+.1)<1e-10);
 const up=new Event('keyup',{cancelable:true});Object.assign(up,{code:'ControlRight',ctrlKey:false,shiftKey:false});win.dispatchEvent(up);f.step(.05);assert.ok(Math.abs(camera.position.z+1.1)<1e-10);f.stop();f.start();f.keys.add('KeyW');f.step(.05);assert.ok(Math.abs(camera.position.z+2.1)<1e-10);f.dispose();
 }finally{if(previous===undefined)delete globalThis.document;else globalThis.document=previous}
});
test('fly movement, shifted speed, release and level are observational',()=>{
 const {camera,controls,f}=setup();f.start();f.keys.add('KeyW');f.step(.1);assert.ok(camera.position.z<0);assert.equal(controls.enabled,false);const p=camera.position.clone();f.stop();f.step(.1);assert.deepEqual(camera.position.toArray(),p.toArray());assert.equal(controls.enabled,true);
 f.start();f.keys.add('KeyC');f.step(.1);assert.ok(Math.abs(f.roll)>0);const roll=f.roll;f.stop();f.beforeOrbit();camera.lookAt(controls.target);f.afterOrbit();assert.equal(f.roll,roll);assert.ok(Math.abs(camera.quaternion.z)>0);f.resetRoll();assert.equal(f.roll,0);assert.ok(Math.abs(camera.quaternion.z)<1e-10);
});
test('local forward follows view rotation and QE follows world up',()=>{
 const {camera,f}=setup();camera.rotation.y=Math.PI/2;f.start();f.keys.add('KeyW');f.step(.1);assert.ok(camera.position.x<0);assert.ok(Math.abs(camera.position.z)<1e-10);f.keys.clear();f.keys.add('KeyE');const p=camera.position.clone();f.step(.1);assert.equal(camera.position.x,p.x);assert.ok(camera.position.y>p.y);
});
test('fly speed wheel/shift and cancellation prevent lingering movement',()=>{
 const {camera,f}=setup();f.setSpeed(5);f.start();f.keys.add('KeyW');f.step(.05);const normal=-camera.position.z;f.keys.add('ShiftLeft');f.step(.05);assert.ok(Math.abs((-camera.position.z-normal)-normal*4)<1e-10);f.stop();const before=camera.position.toArray();f.step(1);assert.deepEqual(camera.position.toArray(),before);assert.equal(f.keys.size,0);
 f.setSpeed(1e6);assert.equal(f.speed,1000);f.setSpeed(.001);assert.equal(f.speed,.05);
});
test('native event bindings stop on blur, cancel, mode change and modal opening',()=>{
 const win=new EventTarget(),doc=new EventTarget();doc.defaultView=win;doc.querySelector=()=>null;const canvas=new EventTarget();canvas.ownerDocument=doc;canvas.setPointerCapture=()=>{};canvas.hasPointerCapture=()=>false;
 const previous=globalThis.document;globalThis.document=doc;
 try{const {camera,controls}=setup();let enabled=true;const f=new FreeView({camera,controls,canvas,canStart:()=>enabled});
  const down=()=>{const e=new Event('pointerdown',{cancelable:true});Object.assign(e,{button:2,pointerId:1});canvas.dispatchEvent(e);assert.equal(f.active,true)};
  for(const kind of ['blur','pointercancel']){down();f.keys.add('KeyW');win.dispatchEvent(new Event(kind));assert.equal(f.active,false);assert.equal(f.keys.size,0)}
  down();enabled=false;f.step(.01);assert.equal(f.active,false);enabled=true;down();doc.querySelector=()=>({open:true});f.step(.01);assert.equal(f.active,false);f.dispose();
 }finally{if(previous===undefined)delete globalThis.document;else globalThis.document=previous}
});
