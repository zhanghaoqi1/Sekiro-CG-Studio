import {test} from 'node:test';
import assert from 'node:assert/strict';
import {History,newProject} from '../editor/core/project.mjs';
import {evaluateCamera,interpolateKeys} from '../editor/core/evaluate.mjs';
import {generateRangeKeys as generate} from '../editor/core/batch-keys.mjs';
import * as batch from '../editor/core/batch-keys.mjs';
const cut=()=>newProject().cuts[0];

test('inclusive range uses original smooth curves and appends an off-grid end',()=>{
 const c=cut();c.camera.keys.position=[{frame:0,value:[0,1,2],mode:'smooth'},{frame:10,value:[10,4,8],mode:'linear'}];
 const expected=[0,3,6,9,10].map(frame=>evaluateCamera(c,frame).position);
 const result=generate(c,{start:0,end:10,step:3,channels:['position']});
 assert.deepEqual(result,{frames:[0,3,6,9,10],count:5,channels:['position']});
 assert.deepEqual(c.camera.keys.position.map(k=>k.value),expected);
 assert.equal(c.camera.keys.position[0].mode,'smooth');
 assert.equal(c.camera.keys.position[1].mode,'linear');
});

test('existing keys, modes, metadata and unselected data survive overlapping generation',()=>{
 const c=cut();c.camera.keys.position=[{frame:7,value:[7,1,0],mode:'hold',note:{a:1}},{frame:0,value:[0,1,0],mode:'bezier',control:[.1,.2,.8,.9]},{frame:2,value:[2,3,4],mode:'smooth'}];
 c.camera.keys.blur=[{frame:1,value:3,mode:'hold'}];c.events=[{id:'event'}];
 const before=structuredClone(c),blur=c.camera.keys.blur;
 generate(c,{start:1,end:5,step:2,channels:['position']});
 for(const old of before.camera.keys.position)assert.deepEqual(c.camera.keys.position.find(k=>k.frame===old.frame),old);
 assert.strictEqual(c.camera.keys.blur,blur);
 assert.deepEqual(c.events,before.events);
 assert.deepEqual(c.camera.position,before.camera.position);
 assert.deepEqual(c.camera.keys.position.map(k=>k.frame),[0,1,2,3,5,7]);
});

test('camera defaults bake independent values on all five channels through duration',()=>{
 const c=cut(),before=structuredClone(c);
 const result=generate(c,{start:c.duration-1,end:c.duration});
 assert.deepEqual(result.channels,['position','rotation','focus','fovH','blur']);
 for(const channel of result.channels)assert.deepEqual(c.camera.keys[channel].map(k=>k.value),[before.camera[channel],before.camera[channel]]);
 c.camera.keys.position[0].value[0]=999;
 assert.equal(c.camera.position[0],before.camera.position[0]);
 assert.deepEqual(c.camera.keys.position[1].value,before.camera.position);
 assert.deepEqual(generate(c,{start:5,end:5,channels:['blur']}).frames,[5]);
});

test('quaternion sampling takes shortest arc and stays normalized',()=>{
 const c=cut(),angle=Math.PI/18;
 c.camera.keys.rotation=[{frame:0,value:[0,0,0,1],mode:'linear'},{frame:10,value:[0,-Math.sin(angle),0,-Math.cos(angle)]}];
 generate(c,{start:0,end:10,step:5,channels:['rotation']});
 const mid=c.camera.keys.rotation.find(k=>k.frame===5).value;
 assert.ok(Math.abs(mid[1]-Math.sin(angle/2))<1e-10);
 assert.ok(Math.abs(mid[3]-Math.cos(angle/2))<1e-10);
 assert.ok(Math.abs(Math.hypot(...mid)-1)<1e-10);
});

test('actor transform channels use binding curves and base values without touching bones',()=>{
 const c=cut();c.actors.hero={offset:[2,3,4],rotation:[0,0,0,1],keys:{offset:[{frame:0,value:[0,0,0],mode:'smooth'},{frame:10,value:[10,0,0]}],bones:[{id:'bone'}]}};
 const before=structuredClone(c),expected=[0,2,4,6,8,10].map(f=>interpolateKeys(before.actors.hero.keys.offset,f));
 generate(c,{start:0,end:10,step:2,actorId:'hero'});
 assert.deepEqual(c.actors.hero.keys.offset.map(k=>k.value),expected);
 assert.deepEqual(c.actors.hero.keys.rotation.map(k=>k.value),expected.map(()=>[0,0,0,1]));
 assert.deepEqual(c.actors.hero.keys.bones,before.actors.hero.keys.bones);
 assert.deepEqual(c.camera,before.camera);
 const base=cut();base.actors.hero={offset:[2,3,4],rotation:[0,0,0,1]};
 generate(base,{start:1,end:2,actorId:'hero',channels:['offset']});
 assert.deepEqual(base.actors.hero.keys.offset.map(k=>k.value),[[2,3,4],[2,3,4]]);
 base.actors.hero.keys.offset[0].value[0]=100;
 assert.deepEqual(base.actors.hero.offset,[2,3,4]);
 assert.deepEqual(base.actors.hero.keys.offset[1].value,[2,3,4]);
});

test('one History edit undoes and redoes the whole batch',()=>{
 const p=newProject(),before=structuredClone(p),h=new History(p);
 h.edit(p=>generate(p.cuts[0],{start:0,end:10}));
 assert.equal(h.past.length,1);const after=structuredClone(h.value);
 assert.deepEqual(h.undo(),before);assert.deepEqual(h.redo(),after);
});

test('invalid ranges, actor IDs, channels and excessive output reject atomically',()=>{
 const cases=[{start:-1,end:5},{start:0,end:151},{start:6,end:5},{start:0.5,end:5},{start:NaN,end:5},{start:0,end:Infinity},{start:0,end:5,step:0},{start:0,end:5,step:1.5},{start:0,end:5,channels:['position','bones']},{start:0,end:5,channels:[]},{start:0,end:5,channels:'position'},{start:0,end:5,actorId:'missing'},{start:0,end:5,actorId:'hero',channels:['position']},{start:0,end:5,mode:'smooth'}];
 for(const options of cases){const c=cut();c.actors.hero={offset:[0,0,0],rotation:[0,0,0,1],keys:{}};const before=structuredClone(c);assert.throws(()=>generate(c,options));assert.deepEqual(c,before)}
 const c=cut();c.duration=100000;const before=structuredClone(c);
 assert.throws(()=>generate(c,{start:0,end:100000}),/100000|limit|过多|上限/i);assert.deepEqual(c,before);
});

test('malformed selected curve values fail before any other selected channel is written',()=>{
 const c=cut();c.camera.keys.blur=[{frame:0,value:NaN}];const before=structuredClone(c);
 assert.throws(()=>generate(c,{start:0,end:5,channels:['position','blur']}));assert.deepEqual(c,before);
});

test('whole-cut actor translation shifts base and all keys while retaining metadata',()=>{
 assert.equal(typeof batch.shiftActorTransform,'function');
 const binding={offset:[1,2,3],rotation:[0,0,0,1],keys:{offset:[{frame:0,value:[2,4,6],mode:'smooth',custom:{a:1}},{frame:10,value:[4,6,8],mode:'hold'}],rotation:[{frame:0,value:[0,0,0,1]}]},speed:2};
 const before=structuredClone(binding),other=binding.keys.rotation,oldKeys=binding.keys.offset;
 assert.strictEqual(batch.shiftActorTransform(binding,'offset',[4,0,2]),binding);
 assert.deepEqual(binding.offset,[4,0,2]);
 assert.deepEqual(binding.keys.offset,before.keys.offset.map(k=>({...k,value:k.value.map((v,i)=>v+[3,-2,-1][i])})));
 assert.strictEqual(binding.keys.rotation,other);assert.equal(binding.speed,2);
 binding.keys.offset[0].value[0]=100;
 assert.deepEqual(oldKeys,before.keys.offset);
 const noKeys={offset:[1,2,3]};batch.shiftActorTransform(noKeys,'offset',[4,5,6]);assert.deepEqual(noKeys,{offset:[4,5,6]});
});

test('whole-cut actor rotation left-multiplies each key by the relative quaternion',()=>{
 assert.equal(typeof batch.shiftActorTransform,'function');
 const s=Math.SQRT1_2,binding={offset:[0,0,0],rotation:[0,0,s,s],keys:{rotation:[{frame:0,value:[s,0,0,s],mode:'bezier',control:[0,0,1,1]},{frame:10,value:[0,0,s,s]}]}};
 // newBase=Ry(90)*oldBase, so a keyed Rx(90) becomes Ry(90)*Rx(90).
 const value=[.5,.5,.5,.5],before=structuredClone(binding);
 batch.shiftActorTransform(binding,'rotation',value);
 assert.deepEqual(binding.rotation,value);
 const expected=[.5,.5,-.5,.5];binding.keys.rotation[0].value.forEach((v,i)=>assert.ok(Math.abs(v-expected[i])<1e-12));
 assert.deepEqual({...binding.keys.rotation[0],value:before.keys.rotation[0].value},before.keys.rotation[0]);
 binding.keys.rotation[1].value.forEach((v,i)=>assert.ok(Math.abs(v-value[i])<1e-12));
 assert.deepEqual(binding.offset,before.offset);
});

test('whole-cut actor transform rejects invalid input and bad keys atomically',()=>{
 assert.equal(typeof batch.shiftActorTransform,'function');
 for(const [property,value] of [['position',[1,2,3]],['offset',[NaN,2,3]],['offset',[1,2]],['rotation',[0,0,0,0]],['rotation',[0,0,1]]]){
  const binding={offset:[1,2,3],rotation:[0,0,0,1],keys:{offset:[{frame:0,value:[1,2,3]}]}};const before=structuredClone(binding);
  assert.throws(()=>batch.shiftActorTransform(binding,property,value));assert.deepEqual(binding,before);
 }
 const binding={offset:[1,2,3],keys:{offset:[{frame:0,value:[0,0,0]},{frame:1,value:[NaN,0,0]}]}},before=structuredClone(binding);
 assert.throws(()=>batch.shiftActorTransform(binding,'offset',[3,4,5]));assert.deepEqual(binding,before);
});
