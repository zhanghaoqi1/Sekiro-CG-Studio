const {app,BrowserWindow,ipcMain}=require('electron');
const path=require('node:path'),fs=require('node:fs/promises'),assert=require('node:assert/strict'),crypto=require('node:crypto'),{spawn}=require('node:child_process');
const ROOT=path.resolve(__dirname,'..'),UI_ROOT=process.env.CG_UI_APP_ROOT||ROOT;
const SOURCE=path.resolve(ROOT,'../../Malevolence/cutscene/s11_02_1480-cutscenebnd-dcx/cut0070/a0000.hkx');
let saved,project,pickValue=SOURCE,reloaded,picks=[],commands=[];
let delayNextRead=false,readStarted=false,releaseRead;
app.setPath('userData',path.join(require('node:os').tmpdir(),'cg-test-cg-motion-'+process.pid));app.disableHardwareAcceleration();app.commandLine.appendSwitch('use-angle','swiftshader');app.commandLine.appendSwitch('enable-unsafe-swiftshader');
const digest=async p=>crypto.createHash('sha256').update(await fs.readFile(p)).digest('hex');
async function worker(q){
 const work=path.join(ROOT,'work/cg-motion-ui');await fs.mkdir(work,{recursive:true});const request=path.join(work,crypto.randomUUID()+'.json');await fs.writeFile(request,JSON.stringify(q));
 let py=path.join(UI_ROOT,'runtime/python/python.exe');try{await fs.access(py)}catch{py='python'}
 return new Promise((resolve,reject)=>{const child=spawn(py,[path.join(UI_ROOT,'backend/worker.py'),request],{cwd:UI_ROOT,env:{...process.env,PYTHONIOENCODING:'utf-8'},windowsHide:true});let out='',err='';child.stdout.on('data',b=>out+=b);child.stderr.on('data',b=>err+=b);child.on('error',reject);child.on('close',code=>{try{const r=JSON.parse(out);if(code||!r.ok)throw Error(r.error||err);resolve(r.result)}catch(e){reject(e)}})})
}
ipcMain.handle('motion:example',()=>project);ipcMain.handle('motion:save',(_,p)=>{saved=p;return null});ipcMain.handle('motion:load',()=>reloaded);ipcMain.handle('motion:pick',(_,o)=>{picks.push(o);return pickValue});ipcMain.handle('motion:read',async(_,p)=>{if(delayNextRead){delayNextRead=false;readStarted=true;await new Promise(resolve=>releaseRead=resolve)}return new Uint8Array(await fs.readFile(p))});ipcMain.handle('motion:run',async(_,q)=>{commands.push(q);return q.command==='capabilities'?{}:worker(q)});
app.whenReady().then(async()=>{
 let win;const checks={};try{
  const beforeHash=await digest(SOURCE),cat=await worker({command:'scanCGMotions',path:SOURCE}),clip=cat.clips.find(c=>c.actorName==='c0000_0000');assert.ok(clip);
  const rig=await worker({command:'extractCGMotion',token:cat.token,clipId:clip.id,start:0,end:0});
  const camera={position:[0,1.6,-4],rotation:[0,1,0,0],fovH:55,focus:[0,1,0],focusTarget:null,blur:0,keys:{position:[{frame:0,value:[0,1.6,-4],mode:'linear'},{frame:100,value:[2,1.6,-4],mode:'linear'}]}};
  const binding={assetId:rig.id,start:0,end:100,sourceStart:0,speed:1,loop:false,offset:[10,2,20],rotation:[0,0,0,1],visible:true,keys:{offset:[{frame:0,value:[10,2,20],mode:'linear'}]}};
  const bad={id:'bad-rig',label:'Incompatible',character:'c9999',skeleton:{names:['root'],parents:[-1],referencePose:[[0,0,0,0,0,0,1,1,1,1]],floatSlots:[]},meshes:[]};
  project={schemaVersion:1,id:'motion-ui',name:'Motion UI native proof',fps:30,cgId:11039999,map:'m11_03',anchor:[100,0,200],assets:{[rig.id]:rig,[bad.id]:bad},actors:[{id:'existing',assetId:rig.id,label:'Existing compatible',resourceName:'c0000_0000',modelMasks:[1,0]},{id:'incompatible',assetId:bad.id,label:'Other rig',resourceName:'c9999_0000'}],cuts:[{id:'current',name:'cut0010',duration:100,actors:{existing:binding,incompatible:{...binding,assetId:bad.id}},events:[],camera},{id:'other',name:'cut0020',duration:100,actors:{existing:structuredClone(binding)},events:[],camera:structuredClone(camera)}]};
  win=new BrowserWindow({width:1540,height:1080,show:false,webPreferences:{preload:path.join(__dirname,'cg-motion-preload.cjs'),contextIsolation:true,sandbox:true,backgroundThrottling:false}});
  const js=s=>win.webContents.executeJavaScript(s,true),click=id=>js(`document.getElementById(${JSON.stringify(id)}).click()`),sleep=()=>new Promise(r=>setTimeout(r,60));
  async function until(s,label){for(let i=0;i<500;i++){if(await js(s))return;await sleep()}throw Error('Timeout: '+label+'; '+await js(`document.getElementById('status').textContent`))}
  const settle=async()=>{await js(`new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))`);await sleep()};
  const save=async()=>{saved=null;await click('save');await until(`!document.getElementById('busy').open`,'save settle').catch(()=>{});for(let i=0;i<20&&!saved;i++)await sleep();assert.ok(saved);return saved};
  const set=async(id,value)=>js(`(()=>{const e=document.getElementById(${JSON.stringify(id)});e.value=${JSON.stringify(String(value))};e.dispatchEvent(new Event('change'))})()`);
  const open=async()=>{await click('importCGMotion');await until(`!!document.getElementById('cgMotionApply')&&document.getElementById('modal').open`,'motion catalog');const options=await js(`Array.from(document.getElementById('cgMotionClip').options).map(o=>({value:o.value,text:o.textContent}))`);await set('cgMotionClip',options.find(o=>o.text.includes('c0000_0000')).value)};
  await win.loadFile(path.join(UI_ROOT,'editor/index.html'));await until(`document.getElementById('status').textContent.includes('Motion UI native proof')`,'project');
  const baseline=await save();
  pickValue=null;await click('importCGMotion');await settle();assert.deepEqual(await save(),baseline);checks.pickerCancellation=true;pickValue=SOURCE;
  await open();await click('closeModal');assert.deepEqual(await save(),baseline);checks.dialogCancellation=true;
  // Hold the actual pose-file read AFTER extraction, then cancel at that async boundary.
  for(const mode of ['close','switch']){
   await open();await set('cgMotionTarget','');await set('cgMotionSourceStart',3);await set('cgMotionSourceEnd',6);
   delayNextRead=true;readStarted=false;await click('cgMotionApply');
   for(let i=0;i<500&&!readStarted;i++)await sleep();assert.ok(readStarted,'delayed pose read reached');
   if(mode==='close')await click('closeModal');
   else await js(`document.querySelectorAll('#cuts .item')[1].click()`);
   releaseRead();await until(`document.getElementById('status').textContent.includes('取消')||document.getElementById('status').textContent.includes('切换')`,'cancellation after pose read');await settle();
   assert.deepEqual(await save(),baseline,'cancellation during pose read must leave both cuts and assets unchanged');
   if(mode==='switch'){await click('closeModal');await js(`document.querySelectorAll('#cuts .item')[0].click()`);await settle()}
  }
  checks.cancellationDuringPoseRead=true;checks.cutSwitchDuringPoseRead=true;
  await open();await set('cgMotionTarget','incompatible');assert.equal(await js(`document.getElementById('cgMotionApply').disabled`),true);assert.ok((await js(`document.getElementById('cgMotionError').textContent`)).length);await set('cgMotionTarget','');checks.rigRejection=true;
  await set('cgMotionSourceStart',3);await set('cgMotionSourceEnd',20);await set('cgMotionPlacement','source');await set('cgMotionAt',12);await click('cgMotionApply');await until(`!document.getElementById('modal').open`,'apply');await settle();
  const added=await save();assert.equal(added.actors.length,3);assert.deepEqual(added.cuts[1],baseline.cuts[1]);assert.deepEqual(added.cuts[0].camera,baseline.cuts[0].camera);assert.deepEqual(added.actors.slice(0,2),baseline.actors);assert.deepEqual(added.cuts[0].actors.existing,baseline.cuts[0].actors.existing);
  const actor=added.actors[2],bind=added.cuts[0].actors[actor.id],asset=added.assets[bind.assetId];assert.equal(bind.start,12);assert.equal(bind.sourceStart,0);assert.equal(bind.loop,false);assert.deepEqual(bind.offset,[0,0,0]);assert.equal(asset.animation.frames,18);assert.equal(asset.animation.fps,clip.fps);assert.deepEqual(asset.sourceRange,[3,20]);assert.equal(asset.sourceCut,'a0000');assert.equal(asset.sourceRole,'c0000_0000');assert.ok(Math.abs(bind.end-(12+17*30/clip.fps))<1e-4);assert.ok(!added.cuts[1].actors[actor.id]);checks.nativeAddKeepsCameraOtherCuts=true;checks.rangeAndSourceFPS=true;
  await js(`document.querySelectorAll('#cuts .item')[1].click()`);await settle();
  const otherFocus=await js(`(()=>{const field=Array.from(document.querySelectorAll('#properties label')).find(e=>e.textContent.includes('持续对焦角色'));return field?Array.from(field.querySelector('select').options).map(o=>o.value):null})()`);
  assert.ok(otherFocus,'other cut camera inspector opens');assert.ok(otherFocus.includes('existing'));assert.ok(!otherFocus.includes(actor.id),'current-cut-only actor excluded from other-cut focus selector');checks.focusSelectorCurrentCutOnly=true;
  await js(`document.querySelectorAll('#cuts .item')[0].click()`);await settle();
  await click('undo');await settle();assert.deepEqual(await save(),baseline);await click('redo');await settle();assert.deepEqual(await save(),added);checks.undoRedoSingleHistory=true;
  await open();await set('cgMotionTarget','existing');await set('cgMotionSourceStart',5);await set('cgMotionSourceEnd',12);await set('cgMotionPlacement','align');await click('cgMotionApply');await until(`!document.getElementById('modal').open`,'replacement');await settle();
  const replaced=await save();assert.equal(replaced.actors.length,3);assert.deepEqual(replaced.actors,added.actors);assert.deepEqual(replaced.cuts[1],added.cuts[1]);assert.deepEqual(replaced.cuts[0].camera,added.cuts[0].camera);assert.notEqual(replaced.cuts[0].actors.existing.assetId,added.cuts[0].actors.existing.assetId);assert.deepEqual(replaced.assets[replaced.cuts[0].actors.existing.assetId].skeleton,rig.skeleton);checks.compatibleReplacement=true;
  const {savePortableProject,readProject}=await import(require('node:url').pathToFileURL(path.join(UI_ROOT,'desktop/storage.mjs')).href);const portable=path.join(ROOT,'work/cg-motion-ui/portable/motion.scgproj');await fs.mkdir(path.dirname(portable),{recursive:true});await savePortableProject(replaced,portable);reloaded=await readProject(portable);
  const portableAsset=reloaded.assets[reloaded.cuts[0].actors.existing.assetId];assert.equal(await digest(portableAsset.animation.dataPath),portableAsset.animation.dataHash);await click('open');await settle();const restored=await save();assert.equal(restored.actors.length,3);assert.deepEqual(restored.cuts,reloaded.cuts);checks.portableSaveReload=true;
  reloaded.cuts[1].camera.focusTarget={actorId:actor.id,boneIndex:0};await click('open');await settle();await js(`document.querySelectorAll('#cuts .item')[1].click()`);await settle();
  assert.ok(await js(`Array.from(document.querySelectorAll('#properties label')).some(e=>e.textContent.includes('持续对焦角色'))`),'stale loaded focus target does not break inspector');
  assert.ok(!(await js(`document.getElementById('status').textContent`)).includes('界面错误'));checks.staleFocusTargetSafe=true;
  assert.equal(await digest(SOURCE),beforeHash);assert.equal(picks.every(o=>o.purpose==='importCGMotion'),true);assert.ok(commands.filter(q=>q.command==='scanCGMotions').length>=3);assert.equal(commands.filter(q=>q.command==='extractCGMotion').length,4);checks.sourceUnchanged=true;checks.realWorkerCommands=true;
  await fs.mkdir(path.join(ROOT,'validation'),{recursive:true});await fs.writeFile(path.join(ROOT,'validation/cg-motion-preview.png'),(await win.webContents.capturePage()).toPNG());await fs.writeFile(path.join(ROOT,'validation/cg_motion_ui_test.json'),JSON.stringify({passed:true,uiRoot:UI_ROOT,source:SOURCE,sourceHash:beforeHash,...checks},null,2));console.log('CG motion UI PASS '+JSON.stringify(checks));app.exit(0);
 }catch(e){console.error(e);if(win)console.error(await win.webContents.executeJavaScript(`document.getElementById('status').textContent`));await fs.mkdir(path.join(ROOT,'validation'),{recursive:true});await fs.writeFile(path.join(ROOT,'validation/cg_motion_ui_test.json'),JSON.stringify({passed:false,uiRoot:UI_ROOT,error:String(e),...checks},null,2));app.exit(1)}
});


