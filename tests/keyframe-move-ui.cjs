const {app,BrowserWindow,ipcMain}=require('electron');
const path=require('node:path'),fs=require('node:fs/promises'),assert=require('node:assert/strict');
const ROOT=path.resolve(__dirname,'..'),UI_ROOT=process.env.CG_UI_APP_ROOT||ROOT;let saved;
app.setPath('userData',path.join(require('node:os').tmpdir(),'cg-test-keyframe-move-'+process.pid));app.disableHardwareAcceleration();app.commandLine.appendSwitch('use-angle','swiftshader');app.commandLine.appendSwitch('enable-unsafe-swiftshader');
ipcMain.handle('curve-test:save',(_,p)=>{saved=p;return null});
app.whenReady().then(async()=>{
 const win=new BrowserWindow({width:1540,height:1080,show:false,webPreferences:{preload:path.join(__dirname,'curve-preload.cjs'),contextIsolation:true,sandbox:true,backgroundThrottling:false}});
 const js=code=>win.webContents.executeJavaScript(code,true),click=id=>js(`document.getElementById(${JSON.stringify(id)}).click()`);
 const wait=()=>new Promise(resolve=>setTimeout(resolve,100));
 const save=async()=>{await click('save');await wait();return structuredClone(saved.cuts[0].camera.keys.position)};
 const set=async(id,value)=>js(`(()=>{const e=document.getElementById(${JSON.stringify(id)});e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change'))})()`);
 try{
  await win.loadFile(path.join(UI_ROOT,'editor/index.html'));await wait();await click('curveTab');
  const rect=await js(`(()=>{const r=document.getElementById('curveCanvas').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()`);
  const point=(f,v)=>({x:Math.round(rect.x+78+f/150*(rect.w-90)),y:Math.round(rect.y+rect.h-28-(v+1)/12*(rect.h-40))});
  async function pointer(type,p,button='left'){win.webContents.sendInputEvent({type,...p,button,clickCount:1});await wait()}
  async function drag(a,b){await pointer('mouseMove',a);await pointer('mouseDown',a);await pointer('mouseMove',b);await pointer('mouseUp',b)}
  await drag(point(100,10.7),point(20,-.7));
  assert.equal(await js(`document.getElementById('curveSelected').textContent`),'已选 3 个');
  const before=await save(),start=point(30,10),end=point(42,9);
  await pointer('mouseMove',start);await pointer('mouseDown',start);await pointer('mouseMove',end);
  assert.deepEqual(await save(),before,'drag preview must not touch project history');
  await pointer('mouseUp',end);
  const moved=await save();assert.deepEqual(moved.map(k=>k.frame),[0,42,72,102,120]);
  const expectedDelta=-(end.y-start.y)/(await js(`document.getElementById('curveCanvas').clientHeight`)-40)*12;
  for(const i of [1,2,3])assert.ok(Math.abs(moved[i].value[0]-(before[i].value[0]+expectedDelta))<.02);
  assert.deepEqual(moved.map(k=>k.value.slice(1)),before.map(k=>k.value.slice(1)));
  assert.equal(await js(`document.getElementById('curveSelected').textContent`),'已选 3 个');
  assert.equal(await js(`Number(document.getElementById('curveFrame').value)`),42);
  await click('undo');assert.deepEqual(await save(),before,'whole drag must undo in one step');await click('redo');assert.deepEqual(await save(),moved);
  // Reselect middle points after undo/redo prunes stale frame selections.
  await drag(point(110,10.7),point(35,-2));
  await set('curveFrameOffset',18);await click('curveMoveFrames');assert.deepEqual(await save(),moved,'unselected frame 120 blocks the entire batch');
  await set('curveFrameOffset',-12);await click('curveMoveFrames');const shifted=await save();assert.deepEqual(shifted.map(k=>k.frame),[0,30,60,90,120]);
  await set('curveFrame',35);assert.deepEqual((await save()).map(k=>k.frame),[0,35,65,95,120]);
  await click('curveSelectAll');await set('curveFrameOffset',1000);await click('curveMoveFrames');assert.deepEqual((await save()).map(k=>k.frame),[30,65,95,125,150]);
  await fs.mkdir(path.join(ROOT,'validation'),{recursive:true});
  await fs.writeFile(path.join(ROOT,'validation/keyframe-move-preview.png'),(await win.webContents.capturePage()).toPNG());
  await fs.writeFile(path.join(ROOT,'validation/keyframe_move_ui_test.json'),JSON.stringify({passed:true,uiRoot:UI_ROOT,transientPreview:true,drag2D:true,axisIsolation:true,oneUndo:true,redo:true,selectionFollows:true,numericOffset:true,activeFrame:true,collisionAtomic:true,groupBoundaryClamp:true},null,2));
  console.log('Keyframe move UI integration PASS');app.exit(0);
 }catch(error){console.error(error);app.exit(1)}
});
