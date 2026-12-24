const {app,BrowserWindow,ipcMain}=require('electron');const path=require('node:path'),fs=require('node:fs/promises'),assert=require('node:assert/strict');
const ROOT=path.resolve(__dirname,'..'),UI_ROOT=process.env.CG_UI_APP_ROOT||ROOT;let saved;
app.disableHardwareAcceleration();app.commandLine.appendSwitch('use-angle','swiftshader');app.commandLine.appendSwitch('enable-unsafe-swiftshader');
ipcMain.handle('curve-test:save',(_,p)=>{saved=p;return null});
app.whenReady().then(async()=>{
 const win=new BrowserWindow({width:1540,height:1080,show:false,webPreferences:{preload:path.join(__dirname,'curve-preload.cjs'),contextIsolation:true,sandbox:true,backgroundThrottling:false,partition:'bezier-layout-'+Date.now()}});
 const js=s=>win.webContents.executeJavaScript(s,true),click=id=>js(`document.getElementById('${id}').click()`),settle=async()=>{await js(`new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))`);await new Promise(r=>setTimeout(r,100))};
 const save=async()=>{await click('save');await settle();return saved};
 async function drag(a,b){for(const e of [{type:'mouseMove',...a},{type:'mouseDown',...a,button:'left',clickCount:1},{type:'mouseMove',...b,button:'left'},{type:'mouseUp',...b,button:'left',clickCount:1}])win.webContents.sendInputEvent(e);await settle()}
 const rect=sel=>js(`(()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()`);
 try{
  await win.loadFile(path.join(UI_ROOT,'editor/index.html'));await settle();await click('curveTab');await settle();
  assert.ok(await js(`!!document.getElementById('curveInterpolation')`),'curve interpolation control exists');
  let r=await rect('#curveCanvas');const point=(f,v)=>({x:Math.round(r.x+78+f/150*(r.w-90)),y:Math.round(r.y+r.h-28-(v+1)/12*(r.h-40))});
  await drag(point(30,10),point(30,10));await js(`document.getElementById('curveInterpolation').value='bezier';document.getElementById('curveInterpolation').dispatchEvent(new Event('change'))`);await settle();
  await drag(point(40,20/3),{x:point(40,20/3).x,y:point(40,20/3).y-25});
  const modified=(await save()).cuts[0];
  const middle=await js(`(async()=>{const {evaluateCamera}=await import('./core/evaluate.mjs');return evaluateCamera(${JSON.stringify(modified)},45).position})()`);
  assert.ok(middle[0]>5.1,'dragging outgoing handle changes camera interpolation');assert.equal(middle[1],1.6);assert.equal(middle[2],-4);
  await click('undo');await settle();const undone=(await save()).cuts[0];const value=await js(`(async()=>{const {evaluateCamera}=await import('./core/evaluate.mjs');return evaluateCamera(${JSON.stringify(undone)},45).position[0]})()`);assert.ok(Math.abs(value-5)<.001,'one undo restores pre-drag segment');
  await click('redo');await settle();
  await js(`document.getElementById('curveTangent').value='horizontal';document.getElementById('curveTangent').dispatchEvent(new Event('change'))`);await settle();assert.equal(Number(await js(`document.getElementById('curveSlopeOut').value`)),0);
  const initial=await rect('#library'),split=await rect('[data-layout-splitter="leftWidth"]');
  await drag({x:Math.round(split.x+split.w/2),y:Math.round(split.y+split.h/2)},{x:Math.round(split.x+split.w/2+45),y:Math.round(split.y+split.h/2)});
  const resized=await rect('#library');assert.ok(resized.w>initial.w+30,'library divider resizes panel');
  const timelineBefore=await rect('#timelinePanel'),ts=await rect('[data-layout-splitter="timelineHeight"]');await drag({x:Math.round(ts.x+ts.w/2),y:Math.round(ts.y+ts.h/2)},{x:Math.round(ts.x+ts.w/2),y:Math.round(ts.y+ts.h/2-35)});
  assert.ok((await rect('#timelinePanel')).h>timelineBefore.h+20,'timeline divider changes height');
  const rightBefore=await rect('#inspector'),rightSplit=await rect('[data-layout-splitter="rightWidth"]');await drag({x:Math.round(rightSplit.x+rightSplit.w/2),y:Math.round(rightSplit.y+rightSplit.h/2)},{x:Math.round(rightSplit.x+rightSplit.w/2-35),y:Math.round(rightSplit.y+rightSplit.h/2)});assert.ok((await rect('#inspector')).w>rightBefore.w+20);
  const curveBefore=await rect('#curvePanel'),curveSplit=await rect('[data-layout-splitter="curveHeight"]');await drag({x:Math.round(curveSplit.x+curveSplit.w/2),y:Math.round(curveSplit.y+curveSplit.h/2)},{x:Math.round(curveSplit.x+curveSplit.w/2),y:Math.round(curveSplit.y+curveSplit.h/2-25)});assert.ok((await rect('#curvePanel')).h>curveBefore.h+15);
  const stored=await js(`localStorage.getItem('sekiro-cg-workspace-layout-v1')`);assert.ok(stored);
  const reloaded=new Promise(resolve=>win.webContents.once('did-finish-load',resolve));win.webContents.reload();await reloaded;await settle();assert.ok(Math.abs((await rect('#library')).w-resized.w)<2,'panel widths survive reload');
  // Hidden-window test exercises the documented maximize fallback without taking
  // foreground native fullscreen away from the user's running editor.
  await js(`document.getElementById('viewport').requestFullscreen=()=>Promise.reject(new Error('hidden test'));void 0`);
  const beforeFullscreen=JSON.stringify((await save()).cuts[0].camera);await click('previewFullscreen');await settle();assert.ok(await js(`document.body.classList.contains('workspace-preview-maximized')||!!document.fullscreenElement`));
  const full=await rect('#viewport');assert.ok(full.w>1200&&full.h>800,'preview occupies window');
  await js(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true}))`);await settle();assert.equal(await js(`document.body.classList.contains('workspace-preview-maximized')||!!document.fullscreenElement`),false);
  assert.equal(JSON.stringify((await save()).cuts[0].camera),beforeFullscreen,'fullscreen never changes camera data');
  await click('curveTab');await settle();r=await rect('#curveCanvas');await drag(point(30,10),point(30,10));await js(`document.getElementById('curveInterpolation').value='bezier';document.getElementById('curveInterpolation').dispatchEvent(new Event('change'))`);await settle();assert.equal((await save()).cuts[0].camera.keys.position.find(k=>k.frame===30).curveModes[0],'bezier');await new Promise(r=>setTimeout(r,500));await fs.writeFile(path.join(ROOT,'validation/bezier-layout-preview.png'),(await win.webContents.capturePage()).toPNG());
  win.setSize(1050,730);await settle();assert.ok(await js(`document.getElementById('curvePanel').getBoundingClientRect().bottom<=innerHeight`));
  await fs.writeFile(path.join(ROOT,'validation/bezier_layout_ui_test.json'),JSON.stringify({passed:true,uiRoot:UI_ROOT,handleDrag:true,axisIndependent:true,undoRedo:true,horizontalTangent:true,panelResize:true,rightPanelResize:true,curveResize:true,timelineResize:true,layoutPersistence:true,fullscreenFallback:true,escapeRestore:true,minimumWindow:true},null,2));console.log('Bezier/layout UI PASS');app.exit(0);
 }catch(e){console.error(e);app.exit(1)}
});
