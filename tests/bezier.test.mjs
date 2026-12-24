import {test} from 'node:test';
import assert from 'node:assert/strict';
import {interpolateKeys,evaluateCamera,setKey} from '../editor/core/evaluate.mjs';
import * as bezier from '../editor/core/bezier.mjs';
import {History,newProject} from '../editor/core/project.mjs';
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,`${a} != ${b}`);
test('absolute handle offsets create arches between equal endpoint values and persist',()=>{
 const keys=[{frame:0,value:[0,2,3],curveModes:{0:'bezier'},bezier:{0:[1/3,8,2/3,8]}},{frame:30,value:[0,12,13]}];
 close(interpolateKeys(keys,15)[0],6);assert.deepEqual(interpolateKeys(keys,15).slice(1),[7,8]);
 close(interpolateKeys(JSON.parse(JSON.stringify(keys)),15)[0],6);
 close(evaluateCamera({camera:{position:[0,0,0],keys:{position:keys}}},15).position[0],6);
});
test('component interpolation and legacy normalized controls remain independent',()=>{
 const keys=[{frame:0,value:[0,0,0],mode:'bezier',control:[1/3,0,2/3,0]},{frame:12,value:[12,12,12]}];
 const next=bezier.setCurveInterpolation(keys,[0],0,'hold');
 close(interpolateKeys(next,6)[0],0);close(interpolateKeys(next,6)[1],1.5);assert.equal(keys[0].curveModes,undefined);
});
test('free handles clamp ordered time and reject invalid input without suppressing overshoot',()=>{
 const keys=[{frame:0,value:0},{frame:10,value:0}];
 const next=bezier.editCurveHandle(keys,0,0,'out',100,8);
 assert.ok(next[0].bezier[0][0]<=next[0].bezier[0][2]);assert.ok(interpolateKeys(next,5)>0);
 assert.deepEqual(bezier.editCurveHandle(keys,0,0,'out',NaN,2),keys);
});
test('aligned handles share physical slope across irregular frame intervals',()=>{
 const keys=[{frame:0,value:0},{frame:10,value:10},{frame:40,value:20}];
 const aligned=bezier.setCurveTangents(keys,[10],0,'aligned');
 const next=bezier.editCurveHandle(aligned,10,0,'out',20,30);
 const handles=bezier.curveHandles(next,10,0);
 close((handles[0].value-10)/(handles[0].frame-10),2);close((handles[1].value-10)/(handles[1].frame-10),2);
});
test('clamped auto preserves extrema and never overshoots on irregular intervals',()=>{
 const keys=[{frame:0,value:0},{frame:2,value:10},{frame:40,value:0}];
 const next=bezier.setCurveTangents(keys,[0,2,40],0,'clamped');
 for(let f=0;f<=40;f+=.1){const v=interpolateKeys(next,f);assert.ok(v>=-1e-5&&v<=10+1e-5)}
 close(bezier.curveHandles(next,2,0)[0].value,10);
});
test('one handle gesture result is one History step with lossless metadata redo',()=>{
 const p=newProject();const keys=[{frame:0,value:[0,1,2]},{frame:30,value:[0,3,4]}];p.cuts[0].camera.keys.position=keys;
 const h=new History(p),next=bezier.editCurveHandle(keys,0,0,'out',10,8);h.edit(p=>p.cuts[0].camera.keys.position=next);
 h.undo();assert.deepEqual(h.value.cuts[0].camera.keys.position,keys);h.redo();assert.deepEqual(JSON.parse(JSON.stringify(h.value)).cuts[0].camera.keys.position,next);
});

test('actual native bake input samples use the same curved camera path',async()=>{
 const fs=await import('node:fs/promises'),os=await import('node:os'),path=await import('node:path');const {bakeProject}=await import('../scripts/bake.mjs');
 const folder=await fs.mkdtemp(path.join(os.tmpdir(),'cg-bezier-bake-'));
 try{const p=newProject();p.cuts[0].duration=30;p.cuts[0].camera.keys.position=bezier.editCurveHandle([{frame:0,value:[0,1,2]},{frame:30,value:[0,1,2]}],0,0,'out',10,8);
 const file=await bakeProject(p,folder),baked=JSON.parse(await fs.readFile(file,'utf8'));close(baked.cuts[0].camera[15][0],3);assert.deepEqual(baked.cuts[0].camera[15].slice(1,3),[1,2]);
 }finally{await fs.rm(folder,{recursive:true,force:true})}
});
test('automatic tangent recalculation follows edited values; free offsets remain intact',()=>{
 const keys=[{frame:0,value:0},{frame:2,value:5},{frame:20,value:12}];
 const next=bezier.setCurveTangents(keys,[0,2,20],0,'clamped');next[1].value=30;
 const changed=bezier.recalculateAutoTangents(next,0);close(bezier.curveHandles(changed,2,0)[0].value,30);
 for(let f=0;f<=20;f+=.1)assert.ok(interpolateKeys(changed,f)<=30+1e-5);
 const manual=bezier.editCurveHandle(keys,0,0,'out',1,8),before=structuredClone(manual[0].bezier);manual[0].value=4;
 assert.deepEqual(bezier.recalculateAutoTangents(manual,0)[0].bezier,before);
});
test('quaternion tracks retain slerp and ignore scalar component metadata',()=>{
 const keys=[{frame:0,value:[0,0,0,1],mode:'linear',curveModes:{0:'hold'},bezier:{0:[.3,100,.7,100]}},{frame:10,value:[0,1,0,0]}];
 const q=interpolateKeys(keys,5,null,true);close(Math.hypot(...q),1);close(q[1],Math.SQRT1_2);close(q[3],Math.SQRT1_2);
});

test('clamped mode bounds former long free handles and invalid control metadata is finite',()=>{
 let keys=[{frame:0,value:0},{frame:10,value:10},{frame:40,value:11}];
 keys=bezier.editCurveHandle(keys,0,0,'out',9,100);
 keys=bezier.setCurveTangents(keys,[0,10,40],0,'clamped');
 for(let f=0;f<=40;f+=.05){const v=interpolateKeys(keys,f);assert.ok(v>=-1e-5&&v<=11+1e-5)}
 const invalid=[{frame:0,value:0,mode:'bezier',bezier:{0:'oops'}},{frame:10,value:10}];
 close(interpolateKeys(invalid,5),5);
});

test('fit includes all Bezier control values so flat-endpoint arches remain visible',()=>{
 const keys=[{frame:0,value:[0,10],curveModes:{0:'bezier'},bezier:{0:[1/3,8,2/3,-4]}},{frame:30,value:[0,20]}];
 assert.deepEqual(bezier.curveFitValues(keys,0),[0,0,8,-4]);assert.deepEqual(bezier.curveFitValues(keys,1),[10,20]);
});

test('real CurveEditor axis resets scalar edits to component zero after vector Y/Z selection',async()=>{
 const {CurveEditor}=await import('../editor/curve-editor.mjs');
 for(const property of ['fovH','blur'])for(const staleAxis of ['1','2']){
  const editor=Object.create(CurveEditor.prototype);editor.$=id=>({value:id==='curveProperty'?property:staleAxis});
  const source=[{frame:0,value:10},{frame:10,value:20}],axis=editor.axis();
  const next=bezier.setCurveInterpolation(source,[0],axis,'hold');
  const cut={camera:{position:[0,0,0],rotation:[0,0,0,1],fovH:55,focus:[0,0,0],blur:0,keys:{[property]:next}}};
  assert.equal(evaluateCamera(cut,5)[property],10,`${property} edit after vector axis ${staleAxis}`);
  assert.equal(axis,0);
 }
 const editor=Object.create(CurveEditor.prototype);editor.$=id=>({value:id==='curveProperty'?'position':'2'});assert.equal(editor.axis(),2);
});

test('setKey updates values without losing physical arches, user modes or independent metadata',()=>{
 const keys=[{frame:0,value:[0,1,2],mode:'smooth',curveModes:{0:'bezier',1:'hold'},tangentModes:{0:'free'},bezier:{0:[1/3,8,2/3,8]},note:{label:'keep'}},{frame:30,value:[0,3,4]}];
 const replacement=[4,1,2],updated=setKey(keys,0,replacement,'linear');
 close(interpolateKeys(keys,15)[0],6);close(interpolateKeys(updated,15)[0],8);
 assert.deepEqual(updated[0],{...keys[0],value:[4,1,2]});
 const saved=JSON.parse(JSON.stringify(updated));assert.deepEqual(saved[0].bezier,keys[0].bezier);close(interpolateKeys(saved,15)[0],8);
 replacement[0]=100;assert.equal(updated[0].value[0],4);assert.equal(keys[0].value[0],0);
 updated[0].bezier[0][1]=100;assert.equal(keys[0].bezier[0][1],8);
 assert.equal(setKey(keys,15,[2,2,2],'hold').find(k=>k.frame===15).mode,'hold');
});
