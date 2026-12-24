const {app,BrowserWindow,ipcMain}=require('electron');
const path=require('node:path'),fs=require('node:fs/promises'),assert=require('node:assert/strict');
const ROOT=path.resolve(__dirname,'..'),UI_ROOT=process.env.CG_UI_APP_ROOT||ROOT;let saved;
app.setPath('userData',path.join(require('node:os').tmpdir(),'cg-curve-ui-'+process.pid));app.disableHardwareAcceleration();app.commandLine.appendSwitch('use-angle','swiftshader');app.commandLine.appendSwitch('enable-unsafe-swiftshader');
ipcMain.handle('curve-test:save',(_,p)=>{saved=p;return null});
app.whenReady().then(async()=>{
 const win=new BrowserWindow({width:1540,height:1080,show:false,webPreferences:{preload:path.join(__dirname,'curve-preload.cjs'),contextIsolation:true,sandbox:true,backgroundThrottling:false}});
 const js=code=>win.webContents.executeJavaScript(code,true),click=id=>js(`document.getElementById(${JSON.stringify(id)}).click()`);
 const wait=()=>new Promise(resolve=>setTimeout(resolve,90));
 const save=async()=>{await click('save');await wait();return saved.cuts[0].camera.keys.position.map(k=>k.value[0])};
 try{
  await win.loadFile(path.join(UI_ROOT,'editor/index.html'));await wait();await click('curveTab');
  assert.equal(await js(`!!document.getElementById('curveZoomX')`),true,'independent X zoom control exists');
  await js(`document.getElementById('curveZoomX').value=2;document.getElementById('curveZoomX').dispatchEvent(new Event('change'))`);
  assert.equal(await js(`document.getElementById('curveZoomY').value`),'1');
  await click('curveFit');
  const rect=await js(`(()=>{const r=document.getElementById('curveCanvas').getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()`);
  const point=(f,v)=>({x:Math.round(rect.x+78+f/150*(rect.w-90)),y:Math.round(rect.y+rect.h-28-(v+1)/12*(rect.h-40))});
  async function drag(a,b,button='left',modifiers=[]){
   win.webContents.sendInputEvent({type:'mouseMove',...a,modifiers});win.webContents.sendInputEvent({type:'mouseDown',button,clickCount:1,...a,modifiers});
   win.webContents.sendInputEvent({type:'mouseMove',...b,button,modifiers});win.webContents.sendInputEvent({type:'mouseUp',button,clickCount:1,...b,modifiers});await js(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);await wait();
  }
  // Reverse marquee excludes the two endpoints and includes three middle keys.
  await drag(point(100,10.7),point(20,-.7));
  assert.equal(await js(`document.getElementById('curveSelected').textContent`),'已选 3 个');
  assert.deepEqual(await save(),[0,10,0,10,0],'selection alone must not edit the project');
  await drag(point(110,-.7),point(125,.7),'left',['shift']);
  assert.equal(await js(`document.getElementById('curveSelected').textContent`),'已选 4 个');
  await drag(point(100,10.7),point(20,-.7));
  await js(`document.getElementById('curveValue').value=12;document.getElementById('curveValue').dispatchEvent(new Event('change'))`);
  assert.deepEqual(await save(),[0,12,2,12,0]);await click('undo');await wait();
  await click('curveSmooth');assert.deepEqual(await save(),[0,10,5,10,0]);
  await click('undo');await wait();assert.deepEqual(await save(),[0,10,0,10,0]);
  await click('redo');await wait();assert.deepEqual(await save(),[0,10,5,10,0]);
  await click('undo');await wait();
  await drag(point(30,10),point(30,9));
  // Native mouse events use integer pixels; allow one vertical pixel at this zoom.
  const tolerance=12/Math.max(1,rect.h-40)+.01;const moved=await save();assert.ok(Math.abs(moved[1]-9)<tolerance);assert.ok(Math.abs(moved[2]+1)<tolerance);assert.ok(Math.abs(moved[3]-9)<tolerance);assert.equal(moved[0],0);
  await click('undo');await wait();
  await click('curveSelectAll');await click('curveSmooth');assert.deepEqual(await save(),[0,5,5,5,0]);
  // Native wheel delivery requires foreground focus. Exercise the real DOM handler
  // in this hidden test window, without stealing focus from the user's editor.
  const center=point(75,5);
  await js(`document.getElementById('curveCanvas').dispatchEvent(new WheelEvent('wheel',{clientX:${center.x},clientY:${center.y},deltaY:-120,bubbles:true,cancelable:true}))`);await wait();
  assert.equal(await js(`document.getElementById('curveZoomX').value`),'1','plain wheel must not zoom X');
  assert.equal(await js(`document.getElementById('curveZoomY').value`),'1','plain wheel must not zoom Y');
  await js(`document.getElementById('curveCanvas').dispatchEvent(new WheelEvent('wheel',{clientX:${center.x},clientY:${center.y},deltaY:-120,ctrlKey:true,bubbles:true,cancelable:true}))`);await wait();
  assert.ok(Number(await js(`document.getElementById('curveZoomX').value`))>1);
  assert.equal(await js(`document.getElementById('curveZoomY').value`),'1');
  assert.equal(await js(`getComputedStyle(document.getElementById('curveScrollX')).visibility`),'visible');
  assert.equal(await js(`getComputedStyle(document.getElementById('curveScrollY')).visibility`),'hidden');
  const xZoom=await js(`document.getElementById('curveZoomX').value`);
  await js(`document.getElementById('curveCanvas').dispatchEvent(new WheelEvent('wheel',{clientX:${center.x},clientY:${center.y},deltaY:-120,altKey:true,bubbles:true,cancelable:true}))`);await wait();
  assert.equal(await js(`document.getElementById('curveZoomX').value`),xZoom);
  assert.ok(Number(await js(`document.getElementById('curveZoomY').value`))>1);
  assert.equal(await js(`getComputedStyle(document.getElementById('curveScrollY')).visibility`),'visible');
  const beforeScroll=await js(`document.getElementById('curveCanvas').getAttribute('aria-label')`);
  await js(`document.getElementById('curveScrollX').scrollLeft+=35;new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);await wait();
  const afterScroll=await js(`document.getElementById('curveCanvas').getAttribute('aria-label')`);
  assert.notEqual(afterScroll,beforeScroll);
  assert.equal(afterScroll.split('，')[1],beforeScroll.split('，')[1],'horizontal scrolling preserves Y range');
  assert.equal(await js(`document.getElementById('curveZoomX').value`),xZoom);
  await fs.writeFile(path.join(ROOT,'validation/curve-scroll-preview.png'),(await win.webContents.capturePage()).toPNG());
  const beforePan=await js(`document.getElementById('curveCanvas').getAttribute('aria-label')`);
  await drag(center,{x:center.x+50,y:center.y+15},'middle');
  assert.notEqual(await js(`document.getElementById('curveCanvas').getAttribute('aria-label')`),beforePan);
  await click('curveFit');await click('curveDelete');assert.deepEqual(await save(),[]);
  await click('undo');await wait();assert.deepEqual(await save(),[0,5,5,5,0]);
  await click('curveSelectAll');
  win.setSize(1050,730);await wait();
  const layout=await js(`(()=>{const p=document.getElementById('curvePanel').getBoundingClientRect();return {bottom:p.bottom,h:innerHeight,scroll:p.height>0}})()`);
  assert.ok(layout.scroll&&layout.bottom<=layout.h,'curve panel stays accessible at the minimum window size');
  win.setSize(1540,1080);await wait();
  await js(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);await wait();
  await fs.writeFile(path.join(ROOT,'validation/curve-tools-preview.png'),(await win.webContents.capturePage()).toPNG());
  await fs.writeFile(path.join(ROOT,'validation/curve_ui_test.json'),JSON.stringify({passed:true,uiRoot:UI_ROOT,reverseMarquee:true,shiftAdd:true,batchNumeric:true,batchDrag:true,numericalSmooth:true,undoRedo:true,independentZoom:true,altZoomIndependent:true,unmodifiedWheelNoZoom:true,scrollbars:true,horizontalScrollPreservesY:true,middlePan:true,batchDelete:true,minimumWindowLayout:true,wheelTest:'DOM event in hidden window; pointer drags use Electron input events'},null,2));
  console.log('Curve UI integration PASS');app.exit(0);
 }catch(e){console.error(e);app.exit(1)}
});
