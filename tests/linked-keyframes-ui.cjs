const {app,BrowserWindow,ipcMain}=require('electron');
const path=require('node:path'),fs=require('node:fs/promises'),assert=require('node:assert/strict');
const ROOT=path.resolve(__dirname,'..'),UI_ROOT=process.env.CG_UI_APP_ROOT||ROOT;let saved;
app.setPath('userData',path.join(require('node:os').tmpdir(),'cg-test-linked-keyframes-'+process.pid));app.disableHardwareAcceleration();app.commandLine.appendSwitch('use-angle','swiftshader');app.commandLine.appendSwitch('enable-unsafe-swiftshader');
ipcMain.handle('linked-key-test:save',(_,p)=>{saved=p;return null});
app.whenReady().then(async()=>{
 const win=new BrowserWindow({width:1540,height:1080,show:false,webPreferences:{preload:path.join(__dirname,'linked-keyframes-preload.cjs'),contextIsolation:true,sandbox:true,backgroundThrottling:false}});
 const js=code=>win.webContents.executeJavaScript(code,true),click=id=>js(`document.getElementById(${JSON.stringify(id)}).click()`),wait=()=>new Promise(resolve=>setTimeout(resolve,90));
 const save=async()=>{await click('save');await wait();return structuredClone(saved.cuts[0].camera.keys)};
 const set=async(id,value)=>js(`(()=>{const e=document.getElementById(${JSON.stringify(id)});e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change'))})()`);
 async function pointer(type,p){win.webContents.sendInputEvent({type,x:p.x,y:p.y,button:'left',...(type==='mouseMove'?{}:{clickCount:1})});await wait()}
 async function drag(a,b){await pointer('mouseMove',a);await pointer('mouseDown',a);await pointer('mouseMove',b);await pointer('mouseUp',b)}
 try{
  await win.loadFile(path.join(UI_ROOT,'editor/index.html'));await wait();await click('curveTab');const original=await save();
  assert.equal(await js(`document.getElementById('curveLinkProperties').checked`),false);await click('curveLinkProperties');assert.deepEqual(await save(),original,'view toggle cannot edit project');
  const r=await js(`(()=>{const r=document.getElementById('curveCanvas').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()`),point=(f,v)=>({x:Math.round(r.x+78+f/150*(r.w-90)),y:Math.round(r.y+r.h-28-(v+1)/12*(r.h-40))});
  await drag(point(100,10.7),point(20,-.7));await set('curveFrameOffset',12);await click('curveMoveFrames');const moved=await save();
  for(const property of ['position','rotation','fovH'])assert.deepEqual(moved[property].map(k=>k.frame),[0,42,72,102,120]);
  assert.deepEqual(moved.rotation.map(k=>k.value),original.rotation.map(k=>k.value));assert.deepEqual(moved.fovH.map(k=>k.value),original.fovH.map(k=>k.value));assert.equal(moved.rotationEuler,undefined);assert.deepEqual(moved.focus,original.focus);
  await click('undo');assert.deepEqual(await save(),original,'one undo restores every linked property');await click('redo');assert.deepEqual(await save(),moved);
  // Reselect the moved group after undo/redo prunes stale selected frame times.
  await drag(point(110,10.7),point(35,-.7));await drag(point(42,10),point(47,9));const dragged=await save();
  for(const property of ['position','rotation','fovH'])assert.deepEqual(dragged[property].map(k=>k.frame),[0,47,77,107,120]);
  const expectedValue=10-(point(47,9).y-point(42,10).y)/(Math.round(r.h)-40)*12;
  assert.ok(Math.abs(dragged.position[1].value[0]-expectedValue)<.02);assert.deepEqual(dragged.rotation.map(k=>k.value),original.rotation.map(k=>k.value));assert.deepEqual(dragged.fovH.map(k=>k.value),original.fovH.map(k=>k.value));
  await click('undo');assert.deepEqual(await save(),moved);
  // A focus edit links blur, leaving the entire camera category alone.
  await set('curveProperty','focus');await click('curveFit');await pointer('mouseMove',point(30,10));await pointer('mouseDown',point(30,10));await pointer('mouseUp',point(30,10));await set('curveFrameOffset',5);await click('curveMoveFrames');const focused=await save();assert.deepEqual(focused.focus.map(k=>k.frame),[0,35,60,90,120]);assert.deepEqual(focused.blur.map(k=>k.frame),[0,35,60,90,120]);assert.deepEqual(focused.position,moved.position);
  // With linking OFF, insert a conflicting FOV time at the future position destination.
  await click('curveLinkProperties');await set('curveProperty','fovH');await click('curveFit');await click('curveClear');
  const fov0={x:Math.round(r.x+78),y:Math.round(r.y+r.h-28-(50-48)/24*(r.h-40))};
  await pointer('mouseMove',fov0);await pointer('mouseDown',fov0);await pointer('mouseUp',fov0);assert.equal(await js(`document.getElementById('curveSelected').textContent`),'已选 1 个');
  await set('curveFrame',47);const beforeCollision=await save();assert.ok(beforeCollision.fovH.some(k=>k.frame===42)&&beforeCollision.fovH.some(k=>k.frame===47));
  await set('curveProperty','position');await drag(point(110,10.7),point(35,-.7));await click('curveLinkProperties');await set('curveFrameOffset',5);await click('curveMoveFrames');assert.deepEqual(await save(),beforeCollision);assert.match(await js(`document.getElementById('status').textContent`),/冲突/);
  await fs.mkdir(path.join(ROOT,'validation'),{recursive:true});await fs.writeFile(path.join(ROOT,'validation/linked-keyframes-preview.png'),(await win.webContents.capturePage()).toPNG());await fs.writeFile(path.join(ROOT,'validation/linked_keyframes_ui_test.json'),JSON.stringify({passed:true,uiRoot:UI_ROOT,defaultOff:true,toggleNoHistory:true,numericLinked:true,nativeDragLinked:true,valueAxisOnly:true,sparseQuaternionPreserved:true,oneUndoRedo:true,focusBlur:true,crossPropertyCollisionAtomic:true},null,2));console.log('Linked keyframes UI integration PASS');app.exit(0);
 }catch(error){console.error(error);app.exit(1)}
});
