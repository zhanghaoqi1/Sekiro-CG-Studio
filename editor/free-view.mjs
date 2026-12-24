import {Vector3,Quaternion,Euler} from 'three';
const Y=new Vector3(0,1,0),Z=new Vector3(0,0,1),keys=new Set(['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','KeyZ','KeyC','KeyR','ShiftLeft','ShiftRight','ControlLeft','ControlRight']);
export class FreeView{
 constructor({camera,controls,canvas,canStart=()=>true,onSpeed=()=>{}}){Object.assign(this,{camera,controls,canvas,canStart,onSpeed});this.keys=new Set();this.speed=20;this.control=false;this.shift=false;this.roll=0;this.active=false;this.listeners=[];if(canvas)this.bind()}
 listen(el,type,fn,options=true){el.addEventListener(type,fn,options);this.listeners.push(()=>el.removeEventListener(type,fn,options))}
 consume(e){e.preventDefault();e.stopImmediatePropagation()}
 blocked(){return !this.canStart()||!!globalThis.document?.querySelector('dialog[open],#busy:not([hidden])')}
 start(event){if(this.blocked())return false;this.active=true;this.keys.clear();this.control=!!event?.ctrlKey;this.shift=!!event?.shiftKey;this.damping=this.controls.enableDamping;this.controls.enableDamping=false;this.controls.update();this.controls.enabled=false;return true}
 stop(){if(!this.active)return;this.active=false;this.keys.clear();this.control=false;this.shift=false;this.controls.enableDamping=this.damping;this.controls.enabled=this.canStart();if(this.canvas&&globalThis.document?.pointerLockElement===this.canvas)document.exitPointerLock();try{if(this.pointerId!==undefined&&this.canvas?.hasPointerCapture(this.pointerId))this.canvas.releasePointerCapture(this.pointerId)}catch{}this.pointerId=undefined}
 setSpeed(value){this.speed=Math.min(1000,Math.max(.05,Number(value)||20));this.onSpeed(this.speed);return this.speed}
 beforeOrbit(){if(this.roll)this.camera.quaternion.multiply(new Quaternion().setFromAxisAngle(Z,-this.roll))}
 afterOrbit(){if(this.roll)this.camera.quaternion.multiply(new Quaternion().setFromAxisAngle(Z,this.roll))}
 resetRoll(){this.beforeOrbit();this.roll=0}
 adoptRoll(){const e=new Euler().setFromQuaternion(this.camera.quaternion,'YXZ');this.roll=e.z}
 look(dx,dy){this.beforeOrbit();const e=new Euler().setFromQuaternion(this.camera.quaternion,'YXZ');e.y-=dx*.0025;e.x=Math.max(-Math.PI/2+.001,Math.min(Math.PI/2-.001,e.x-dy*.0025));e.z=0;this.camera.quaternion.setFromEuler(e);this.afterOrbit();this.syncTarget()}
 syncTarget(){const distance=Math.max(.1,this.camera.position.distanceTo(this.controls.target));this.controls.target.copy(this.camera.position).addScaledVector(new Vector3(0,0,-1).applyQuaternion(this.camera.quaternion),distance)}
 step(dt){if(!this.active)return;if(this.blocked()){this.stop();return}dt=Math.min(.05,Math.max(0,dt));const k=this.keys;if(k.has('KeyR'))this.resetRoll();const roll=(+k.has('KeyC')-+k.has('KeyZ'))*dt*1.4;if(roll){this.camera.quaternion.multiply(new Quaternion().setFromAxisAngle(Z,roll));this.roll+=roll}const d=new Vector3(+k.has('KeyD')-+k.has('KeyA'),0,+k.has('KeyS')-+k.has('KeyW')).applyQuaternion(this.camera.quaternion);d.addScaledVector(Y,+k.has('KeyE')-+k.has('KeyQ'));if(d.lengthSq()){d.normalize().multiplyScalar(this.speed*dt*(this.control||k.has('ControlLeft')||k.has('ControlRight')?.1:this.shift||k.has('ShiftLeft')||k.has('ShiftRight')?4:1));this.camera.position.add(d);this.controls.target.add(d)}}
 bind(){const c=this.canvas,w=c.ownerDocument.defaultView,d=c.ownerDocument;
  this.listen(c,'pointerdown',e=>{if(e.button!==2||this.blocked())return;this.consume(e);if(!this.start(e))return;this.pointerId=e.pointerId;try{c.setPointerCapture(e.pointerId)}catch{} });
  this.listen(w,'pointermove',e=>{if(!this.active)return;this.consume(e);if((e.buttons&2)===0&&d.pointerLockElement!==c){this.stop();return}this.look(e.movementX||0,e.movementY||0)});
  this.listen(w,'pointerup',e=>{if(this.active&&e.button===2){this.consume(e);this.stop()}});
  for(const event of ['blur','pointercancel'])this.listen(w,event,()=>this.stop());
  this.listen(c,'lostpointercapture',()=>this.stop());this.listen(d,'pointerlockerror',()=>this.stop());this.listen(d,'pointerlockchange',()=>{if(this.active&&this.hadLock&&d.pointerLockElement!==c)this.stop();this.hadLock=d.pointerLockElement===c});
  this.listen(w,'keydown',e=>{if(!this.active)return;if(this.blocked()){this.stop();return}this.control=!!e.ctrlKey;this.shift=!!e.shiftKey;if(keys.has(e.code)){this.consume(e);this.keys.add(e.code)}});
  this.listen(w,'keyup',e=>{if(this.active){this.control=!!e.ctrlKey;this.shift=!!e.shiftKey;if(keys.has(e.code)){this.consume(e);this.keys.delete(e.code)}}});
  this.listen(c,'wheel',e=>{if(this.active){this.consume(e);this.setSpeed(this.speed*Math.exp(-e.deltaY*.001))}},{capture:true,passive:false});
  this.listen(c,'contextmenu',e=>{if(this.canStart())this.consume(e)});
 }
 dispose(){this.stop();this.listeners.forEach(fn=>fn())}
}
