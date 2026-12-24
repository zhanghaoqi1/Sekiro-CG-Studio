import {test} from 'node:test'
import assert from 'node:assert/strict'
import {writeSelectionKeys,keyAction} from '../editor/core/selection-keys.mjs'
import {newProject,validateProject} from '../editor/core/project.mjs'

const role={kind:'actor',id:'a'}
const camera={kind:'camera'},focus={kind:'focus'}
const setup=()=>{
 const cut=newProject().cuts[0]
 cut.actors.a={start:0,end:80,offset:[0,2,0],rotation:[0,0,0,1],
  clips:[{id:'second',start:70,end:140,offset:[3,4,5],rotation:[0,0,0,1]}]}
 return cut
}
test('Single camera and focus actions preserve the other lane',()=>{
 const p=newProject(),c=p.cuts[0],prev=structuredClone(c.camera)
 writeSelectionKeys(c,[camera],27)
 assert.deepEqual(c.camera.keys.focus,prev.keys?.focus)
 for(const k of ['position','rotation','fovH'])assert(c.camera.keys[k].some(x=>x.frame===27))
 const before=structuredClone(c.camera.keys)
 writeSelectionKeys(c,[focus],30)
 assert(c.camera.keys.focus.some(k=>k.frame===30))
 for(const k of ['position','rotation','fovH'])assert.deepEqual(c.camera.keys[k],before[k])
 validateProject(p)
})
test('Combined command records both lanes and replaces keys at the same frame',()=>{
 const c=setup()
 for(let i=0;i<2;i++)writeSelectionKeys(c,[camera,focus],37)
 for(const k of ['position','rotation','fovH','focus'])assert.equal(c.camera.keys[k].filter(x=>x.frame===37).length,1)
})
test('Primary and overlapping actor clips can be addressed independently',()=>{
 const c=setup(),previous=structuredClone(c.camera),base=c.actors.a,other=base.clips[0]
 writeSelectionKeys(c,[{...role,clipId:'primary'}],72)
 assert.deepEqual(base.keys.offset[0].value,[0,2,0])
 assert.equal(other.keys,undefined)
 writeSelectionKeys(c,[{...role,clipId:'second'}],72,'linear',{offset:[1,2,3]})
 assert.deepEqual(other.keys.offset[0].value,[1,2,3])
 assert.equal(other.keys.rotation,undefined)
 writeSelectionKeys(c,[role],110)
 assert.equal(other.keys.rotation[0].frame,110)
 assert.deepEqual(c.camera,previous)
})
test('Invalid or unrelated selections cannot change an actor or a camera',()=>{
 const c=setup(),previous=structuredClone(c)
 for(const selection of [[role,camera],[{kind:'event'}],[{kind:'light'}],[{kind:'subtitle'}],[{...role,clipId:'second'}],[{...camera,clipId:'missing'}],[]]){
  assert.equal(keyAction(c,selection,30),'')
  assert.throws(()=>writeSelectionKeys(c,selection,30))
 }
 assert.deepEqual(c,previous)
})
test('Pasted shots and separate focus clips keep their keys inside the selected layer',()=>{
 const c=setup(),cam=c.camera,overlay=structuredClone(cam),before=structuredClone(cam.keys)
 const lens={id:'lens',start:10,end:50,focus:[1,4,2],keys:{}}
 cam.clips=[{id:'shot',start:5,end:90,camera:overlay}]
 cam.focusClips=[lens]
 writeSelectionKeys(c,[camera],25)
 writeSelectionKeys(c,[{...focus,clipId:'lens'}],25)
 assert(overlay.keys.position.some(k=>k.frame===25))
 assert.deepEqual(lens.keys.focus[0].value,lens.focus)
 assert.deepEqual(cam.keys,before)
 assert.equal(overlay.baseClipEnabled,cam.baseClipEnabled)
 assert.equal(keyAction(c,[{...camera,clipId:'shot'}],100),'')
})
test('Motion path progress stays on its own channel',()=>{
 const c=setup(),prev=structuredClone(c.camera.keys?.position)
 const points=[0,1].map(x=>({id:'p'+x,mode:'linear',position:[x,x,x],in:[0,0,0],out:[0,0,0]}))
 c.camera.path={enabled:true,start:0,end:90,points,progress:[{frame:0,value:0},{frame:90,value:1}]}
 writeSelectionKeys(c,[camera],45)
 assert.equal(c.camera.path.progress.find(k=>k.frame===45).value,.5)
 assert.deepEqual(c.camera.keys?.position,prev)
})
