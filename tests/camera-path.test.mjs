import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCameraPath,validateCameraPath,pathPosition,pathTangent,pathPolyline,pathLength,movePathControl,insertPathPoint,removePathPoint,pathControlPosition,setPathPointMode} from '../editor/core/camera-path.mjs';
import {newProject,History,serializeProject} from '../editor/core/project.mjs';
const close=(a,b,tol=1e-6)=>a.forEach((v,i)=>assert.ok(Math.abs(v-b[i])<=tol,`${a} != ${b}`));
const make=(positions)=>createCameraPath(positions,{start:5,end:105});

test('creates editable world-space auto route with independent smooth progress',()=>{
 const positions=[[123,-4,9],[125,8,-10],[130,3,11]],path=make(positions);
 assert.equal(validateCameraPath(path),true);assert.equal(path.enabled,true);
 assert.equal(new Set(path.points.map(p=>p.id)).size,3);
 assert.deepEqual(path.progress,[{frame:5,value:0,mode:'smooth'},{frame:105,value:1,mode:'smooth'}]);
 positions[0][0]=999;assert.equal(path.points[0].position[0],123);
 close(pathPosition(path,0),[123,-4,9]);close(pathPosition(path,1),[130,3,11]);
 close(pathPosition(path,-3),[123,-4,9]);close(pathPosition(path,3),[130,3,11]);
});

test('arc-length fractions remove speed dependence on anchor spacing',()=>{
 let path=make([[0,0,0],[1,0,0],[101,0,0]]);
 for(const point of path.points)path=setPathPointMode(path,point.id,'linear');
 for(const u of [0,.01,.1,.5,.9,1])close(pathPosition(path,u),[101*u,0,0],1e-5);
 assert.ok(Math.abs(pathLength(path)-101)<1e-7);close(pathTangent(path,.5),[1,0,0]);
});

test('cubic handles produce real curvature and near-uniform distance on a quarter circle',()=>{
 let path=make([[1,0,0],[0,1,0]]),[a,b]=path.points;
 path=setPathPointMode(path,a.id,'free');path=setPathPointMode(path,b.id,'free');
 path=movePathControl(path,{pointId:a.id,handle:'out'},[1,.55228475,0]);
 path=movePathControl(path,{pointId:b.id,handle:'in'},[.55228475,1,0]);
 close(pathPosition(path,.5),[Math.SQRT1_2,Math.SQRT1_2,0],.0001);
 assert.ok(Math.abs(pathLength(path)-Math.PI/2)<.0003);
 const line=pathPolyline(path,64),lengths=line.slice(1).map((v,i)=>Math.hypot(...v.map((n,j)=>n-line[i][j])));
 assert.ok(Math.max(...lengths)-Math.min(...lengths)<.00002);
 close(pathTangent(path,.5),[-Math.SQRT1_2,Math.SQRT1_2,0],.0001);
});

test('point edits preserve relative free handles and recompute auto neighbors without mutating source',()=>{
 const source=make([[0,0,0],[3,2,0],[8,0,0]]),before=structuredClone(source),id=source.points[1].id;
 const moved=movePathControl(source,{pointId:id,handle:'position'},[5,4,10]);
 assert.deepEqual(source,before);assert.notDeepEqual(moved.points[0].out,source.points[0].out);
 let free=movePathControl(source,{pointId:id,handle:'out'},[4,5,6]);
 assert.equal(free.points[1].mode,'free');close(free.points[1].out,[1,3,6]);
 const offsets=structuredClone(free.points[1]);free=movePathControl(free,{pointId:id,handle:'position'},[9,9,9]);
 close(free.points[1].in,offsets.in);close(free.points[1].out,offsets.out);
 close(pathControlPosition(free,{pointId:id,handle:'out'}),[10,12,15]);
});

test('aligned handle edits mirror direction and preserve opposite handle length',()=>{
 let path=make([[0,0,0],[6,0,0]]),id=path.points[0].id;
 path=setPathPointMode(path,id,'aligned');const length=Math.hypot(...path.points[0].in);
 path=movePathControl(path,{pointId:id,handle:'out'},[0,3,0]);
 close(path.points[0].out,[0,3,0]);close(path.points[0].in,[0,-length,0]);
 path=movePathControl(path,{pointId:id,handle:'out'},[0,0,0]);
 assert.ok(path.points[0].in.every(Number.isFinite));
});

test('effective auto controls ignore stale stored handles and cache follows in-place geometry changes',()=>{
 const path=make([[0,0,0],[6,0,0]]);pathLength(path);
 path.points[1].position=[12,0,0];path.points[0].out=[200,900,0];
 close(pathPosition(path,.5),[6,0,0],.001);close(pathControlPosition(path,{pointId:path.points[0].id,handle:'out'}),[4,0,0]);
 assert.ok(Math.abs(pathLength(path)-12)<1e-6);
 path.points.forEach(p=>p.mode='free');path.points[0].out=[0,10,0];path.points[1].in=[0,10,0];
 assert.ok(pathLength(path)>12);assert.ok(pathPosition(path,.5)[1]>0);
 const before=pathPosition(path,.3);path.progress[0].value=.7;close(pathPosition(path,.3),before);
});

test('insert and remove preserve source metadata, require two points and strict ids',()=>{
 const path=make([[0,0,0],[6,0,0]]);path.custom={label:'retain'};
 const inserted=insertPathPoint(path,path.points[0].id,[3,4,5]);
 assert.equal(path.points.length,2);assert.equal(inserted.points.length,3);assert.deepEqual(inserted.custom,path.custom);
 assert.deepEqual(removePathPoint(inserted,inserted.points[1].id),path);
 assert.throws(()=>removePathPoint(path,path.points[0].id));
 assert.throws(()=>insertPathPoint(path,'missing',[0,0,0]));
 assert.throws(()=>movePathControl(path,{pointId:'missing',handle:'out'},[0,0,0]));
});

test('repeated and zero-length routes stay finite and return independent arrays',()=>{
 const path=make([[2,3,4],[2,3,4],[2,3,4]]);
 assert.equal(pathLength(path),0);close(pathTangent(path,.5),[0,0,0]);
 for(const u of [0,.1,.5,1])close(pathPosition(path,u),[2,3,4]);
 const line=pathPolyline(path,7);assert.equal(line.length,7);line[0][0]=99;assert.equal(line[1][0],2);assert.equal(path.points[0].position[0],2);
 assert.equal(pathPolyline(path).length,128);
});

test('validates before mutations and caps hostile sizes/samples',()=>{
 const good=make([[0,0,0],[1,2,3]]);
 for(const mutate of [p=>p.points[0].position[0]=NaN,p=>p.points[0].out=[Infinity,0,0],p=>p.points[1].id=p.points[0].id,p=>p.points[0].mode='bad',p=>p.end=p.start,p=>p.progress[0].value=2,p=>p.progress[0].frame=Infinity]){
  const bad=structuredClone(good);mutate(bad);assert.throws(()=>validateCameraPath(bad));assert.throws(()=>removePathPoint(bad,bad.points[0].id));
 }
 assert.throws(()=>make(Array.from({length:513},()=>[0,0,0])));
 for(const n of [NaN,Infinity,0,-1,100000000])assert.throws(()=>pathPolyline(good,n));
 assert.throws(()=>pathPosition(good,NaN));
 good.progress[0].frame=-100;good.progress[1].frame=500;assert.equal(validateCameraPath(good),true);
});

test('path bounds require safe integer frames, independently of fractional progress key times',()=>{
 for(const [start,end] of [[.5,4.75],[0,4.5],[Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER+1],[0,Infinity]]){
  assert.throws(()=>createCameraPath([[0,0,0],[1,0,0]],{start,end}),/frame|integer/i);
 }
 const path=make([[0,0,0],[1,0,0]]);path.progress[0].frame=.5;path.progress[1].frame=4.75;
 assert.equal(validateCameraPath(path),true);
 path.end=105.5;assert.throws(()=>validateCameraPath(path),/frame|integer/i);
});

test('validation accepts only implemented progress modes and existing camera orientation',()=>{
 const path=make([[0,0,0],[1,0,0]]);
 for(const mode of ['linear','smooth','hold','bezier']){
  path.progress[0].mode=mode;assert.equal(validateCameraPath(path),true);
 }
 for(const mode of ['easeIn','easeOut','unknown']){
  path.progress[0].mode=mode;assert.throws(()=>validateCameraPath(path),/progress interpolation/);
 }
 path.progress[0].mode='linear';path.orientation='existing';assert.equal(validateCameraPath(path),true);
 path.orientation='tangent';assert.throws(()=>validateCameraPath(path),/orientation/);
});

test('save, reload, clone and History preserve editable path metadata',()=>{
 const p=newProject();p.cuts[0].camera.path=make([[0,0,0],[6,4,-2]]);
 const h=new History(p),original=structuredClone(p.cuts[0].camera.path);
 h.edit(next=>{const path=next.cuts[0].camera.path;next.cuts[0].camera.path=movePathControl(path,{pointId:path.points[0].id,handle:'position'},[1,2,3])});
 const saved=JSON.parse(serializeProject(h.value));assert.equal(validateCameraPath(saved.cuts[0].camera.path),true);
 assert.deepEqual(h.undo().cuts[0].camera.path,original);assert.deepEqual(h.redo().cuts[0].camera.path,saved.cuts[0].camera.path);
});
