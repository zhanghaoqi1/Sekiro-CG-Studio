const {app,BrowserWindow,ipcMain}=require('electron');
const path=require('node:path'),fs=require('node:fs/promises'),assert=require('node:assert/strict');
const ROOT=path.resolve(__dirname,'..'),UI_ROOT=process.env.CG_UI_APP_ROOT||ROOT;let saved;
app.setPath('userData',path.join(require('node:os').tmpdir(),'cg-test-timeline-keyframe-'+process.pid));app.disableHardwareAcceleration();app.commandLine.appendSwitch('use-angle','swiftshader');app.commandLine.appendSwitch('enable-unsafe-swiftshader');
ipcMain.handle('timeline-key-test:save',(_,p)=>{saved=p;return null});
app.whenReady().then(async()=>{
 const win=new BrowserWindow({width:1540,height:1080,show:false,webPreferences:{preload:path.join(__dirname,'timeline-keyframe-preload.cjs'),contextIsolation:true,sandbox:true,backgroundThrottling:false}});
 const js=code=>win.webContents.executeJavaScript(code,true),click=id=>js(`document.getElementById(${JSON.stringify(id)}).click()`);
 const wait=()=>new Promise(resolve=>setTimeout(resolve,80));
 const save=async()=>{await click('save');await wait();return structuredClone(saved.cuts[0].camera.keys)};
 async function pointer(type,p){win.webContents.sendInputEvent({type,x:p.x,y:p.y,button:'left',...(type==='mouseMove'?{}:{clickCount:1})});await wait()}
 async function drag(a,b){await pointer('mouseMove',a);await pointer('mouseDown',a);await pointer('mouseMove',b);await pointer('mouseUp',b)}
 const diamond=async(property,frame)=>js(`(()=>{const d=document.querySelector('.keyDiamond[data-property="${property}"][data-frame="${frame}"]'),r=d.getBoundingClientRect(),lane=d.parentElement.getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2),width:document.querySelector('.clip.camera').getBoundingClientRect().width}})()`);
 try{
  await win.loadFile(path.join(UI_ROOT,'editor/index.html'));await wait();await click('fitTimeline');await wait();await click('curveTab');
  const before=await save(),r=await js(`(()=>{const r=document.getElementById('curveCanvas').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()`);
  const curvePoint=(f,v)=>({x:Math.round(r.x+78+f/150*(r.w-90)),y:Math.round(r.y+r.h-28-(v+1)/12*(r.h-40))});
  await drag(curvePoint(100,10.7),curvePoint(20,-.7));assert.equal(await js(`document.getElementById('curveSelected').textContent`),'已选 3 个');
  const a=await diamond('position',30),b={x:Math.round(a.x+a.width*12/150),y:a.y};
  await pointer('mouseMove',a);await pointer('mouseDown',a);await pointer('mouseMove',b);
  // Hidden Electron windows coalesce captured native moves until release. Send
  // one DOM move through the real handler to inspect the intermediate preview.
  await js(`document.querySelector('.keyDiamond[data-property="position"][data-frame="30"]').parentElement.dispatchEvent(new PointerEvent('pointermove',{pointerId:1,clientX:${b.x},clientY:${b.y},bubbles:true}))`);
  assert.deepEqual(await save(),before,'timeline preview cannot write project');
  assert.ok(await js(`Math.abs(parseFloat(document.querySelector('.keyDiamond[data-property="position"][data-frame="30"]').style.left)-document.querySelector('.clip.camera').getBoundingClientRect().width*42/150)<1`));
  await pointer('mouseUp',b);const moved=await save();assert.deepEqual(moved.position.map(k=>k.frame),[0,42,72,102,120]);assert.deepEqual(moved.position.map(k=>k.value),before.position.map(k=>k.value));
  assert.equal(await js(`document.getElementById('curveSelected').textContent`),'已选 3 个');await click('undo');assert.deepEqual(await save(),before);await click('redo');assert.deepEqual(await save(),moved);
  // Clicking another lane switches the property and selects only that lane's key.
  const f=await diamond('focus',30);await drag(f,{x:Math.round(f.x+f.width*12/150),y:f.y});const focusMoved=await save();assert.deepEqual(focusMoved.focus.map(k=>k.frame),[0,42,60,90,120]);assert.deepEqual(focusMoved.position,moved.position);
  assert.equal(await js(`document.getElementById('curveProperty').value`),'focus');assert.equal(await js(`document.getElementById('curveSelected').textContent`),'已选 1 个');
  const collision=await diamond('focus',42);await drag(collision,{x:Math.round(collision.x+collision.width*18/150),y:collision.y});assert.deepEqual(await save(),focusMoved);assert.match(await js(`document.getElementById('status').textContent`),/冲突/);
  // Cancel must restore preview and leave serialized records untouched.
  await js(`(()=>{const d=document.querySelector('.keyDiamond[data-property="focus"][data-frame="42"]'),r=d.getBoundingClientRect();d.dispatchEvent(new PointerEvent('pointerdown',{pointerId:1,button:0,clientX:r.x,clientY:r.y,bubbles:true}));d.dispatchEvent(new PointerEvent('pointermove',{pointerId:1,clientX:r.x+40,clientY:r.y,bubbles:true}));d.dispatchEvent(new PointerEvent('pointercancel',{pointerId:1,bubbles:true}))})()`);
  assert.deepEqual(await save(),focusMoved);
  await click('curveSelectAll');const boundary=await diamond('focus',42);await drag(boundary,{x:Math.round(boundary.x+boundary.width*.25),y:boundary.y});assert.deepEqual((await save()).focus.map(k=>k.frame),[30,72,90,120,150]);
  await fs.mkdir(path.join(ROOT,'validation'),{recursive:true});await fs.writeFile(path.join(ROOT,'validation/timeline-keyframe-preview.png'),(await win.webContents.capturePage()).toPNG());
  await fs.writeFile(path.join(ROOT,'validation/timeline_keyframe_ui_test.json'),JSON.stringify({passed:true,uiRoot:UI_ROOT,nativeDrag:true,transientPreview:true,previewTest:'DOM pointermove in hidden window; gesture press/release and edits use native Electron input',multiSelection:true,oneUndoRedo:true,valuesPreserved:true,focusLane:true,propertySwitch:true,collisionAtomic:true,cancelNoMutation:true,wholeGroupClamp:true},null,2));
  console.log('Timeline keyframe UI integration PASS');app.exit(0);
 }catch(error){console.error(error);app.exit(1)}
});
