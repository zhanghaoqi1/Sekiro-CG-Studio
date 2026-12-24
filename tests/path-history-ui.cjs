const nativeGizmoXTarget=require('./native-gizmo-target.cjs');
const {app,BrowserWindow,ipcMain}=require('electron');
const path=require('node:path'),assert=require('node:assert/strict'),fs=require('node:fs/promises');
const ROOT=path.resolve(__dirname,'..'),UI_ROOT=process.env.CG_UI_APP_ROOT||ROOT;let saved;
app.setPath('userData',path.join(require('node:os').tmpdir(),'cg-test-path-history-'+process.pid));app.disableHardwareAcceleration();app.commandLine.appendSwitch('use-angle','swiftshader');app.commandLine.appendSwitch('enable-unsafe-swiftshader');ipcMain.handle('assist:save',(_,p)=>{saved=p;return null});
app.whenReady().then(async()=>{
 const win=new BrowserWindow({width:1800,height:1100,show:false,webPreferences:{preload:path.join(__dirname,'camera-assist-preload.cjs'),contextIsolation:true,sandbox:true,backgroundThrottling:false,offscreen:true,partition:'path-history-'+Date.now()}});
 win.webContents.on('console-message',(_,level,msg)=>console.log('renderer:',msg));
 const js=s=>win.webContents.executeJavaScript(s,true).catch(e=>{console.error('Failed JS:',s);throw e}),click=id=>js(`document.getElementById('${id}').click()`),settle=()=>new Promise(r=>setTimeout(r,140)),change=(id,value)=>js(`document.getElementById('${id}').value=${JSON.stringify(value)};document.getElementById('${id}').dispatchEvent(new Event('change'))`),save=async()=>{await click('save');await settle();return structuredClone(saved)},input=async e=>{win.webContents.sendInputEvent(e);await settle()};
 try{
  await win.loadFile(path.join(UI_ROOT,'editor/index.html'));await settle();
  // Capture the existing app instance through its shared module prototype; no
  // replacement scene, callbacks, project values, or History implementation.
  await js(`(async()=>{const {Viewport}=await import('./viewport.mjs');const update=Viewport.prototype.update;Viewport.prototype.update=function(...args){window.pathTestView=this;return update.apply(this,args)}})()`);await settle();
  const original=await save();await click('cameraPath');await click('createPath');await settle();assert.equal(await js(`pathTestView.gizmo.object===pathTestView.proxy`),true,'new route control is immediately editable');
  let p=await save();assert.ok(p.cuts[0].camera.path.enabled);await change('pathX',-3);await click('applyPathPosition');await change('pathPoint',p.cuts[0].camera.path.points[2].id);await change('pathX',3);await click('applyPathPosition');await click('pathPerspective');await settle();
  const before=await save();
  const hit=await js(`(()=>{const v=pathTestView,r=v.renderer.domElement.getBoundingClientRect();window.pathProject=q=>{q=q.clone().project(v.freeCamera);return {x:Math.round(r.x+(q.x+1)*r.width/2),y:Math.round(r.y+(1-q.y)*r.height/2)}};return v.pathView.markers.filter(m=>m.userData.pathSelection.handle==='position').map(m=>({...pathProject(m.position),id:m.userData.pathSelection.pointId})).find(q=>document.elementFromPoint(q.x,q.y)===v.renderer.domElement)})()`);assert.ok(hit,'a visible anchor is accessible beside the modeless panel');
  await input({type:'mouseMove',x:hit.x,y:hit.y});await input({type:'mouseDown',x:hit.x,y:hit.y,button:'left',clickCount:2});await input({type:'mouseUp',x:hit.x,y:hit.y,button:'left',clickCount:2});
  assert.equal(await js(`pathTestView.pathSelection?.pointId`),hit.id);
  const drag=await js(`(${nativeGizmoXTarget.toString()})(pathTestView)`);assert.equal(drag.axis,'X','rounded start pixel resolves to X shaft');assert.equal(drag.uncovered,true,'gizmo shaft remains accessible beside path panel');
  await input({type:'mouseMove',...drag.start});assert.equal(await js(`pathTestView.gizmo.axis`),'X','native pointer hover selects X shaft');await input({type:'mouseDown',...drag.start,button:'left',clickCount:1});assert.equal(await js(`pathTestView.gizmo.axis`),'X','native drag starts on X shaft');await input({type:'mouseMove',...drag.end});
  assert.equal(await js(`!!pathTestView.previewPath`),true,'actual app shows transient spatial preview');assert.deepEqual(await save(),before,'save during drag retains committed source');
  await input({type:'mouseUp',...drag.end,button:'left',clickCount:1});
  const after=await save();assert.notDeepEqual(after.cuts[0].camera.path,before.cuts[0].camera.path,'native release reached app callback and History');assert.deepEqual(after.actors,original.actors);assert.deepEqual(after.cuts[0].actors,original.cuts[0].actors);assert.deepEqual(after.assets,original.assets);assert.deepEqual(after.cuts[0].camera.keys,before.cuts[0].camera.keys,'dormant position keys preserved');
  await click('undo');await settle();assert.deepEqual(await save(),before,'one undo restores entire exact predrag project');await click('redo');await settle();assert.deepEqual(await save(),after,'one redo restores exact postdrag project');
  await js(`document.querySelector('#actors .item').click()`);await click('closePath');await settle();assert.equal(await js(`!!pathTestView.selected&&pathTestView.gizmo.object===pathTestView.proxy`),true,'closing path panel restores actor chosen in sidebar');assert.equal(await js(`pathTestView.pathEditing`),false);await js(`document.querySelector('#actors .item').click()`);await settle();assert.equal(await js(`!!pathTestView.selected&&pathTestView.gizmo.object===pathTestView.proxy`),true,'actor gizmo can be selected again after closing panel');assert.deepEqual((await save()).cuts[0].actors,original.cuts[0].actors);
  await fs.mkdir(path.join(ROOT,'validation'),{recursive:true});await fs.writeFile(path.join(ROOT,'validation/path_history_ui_test.json'),JSON.stringify({passed:true,uiRoot:UI_ROOT,actualRootApp:true,nativeAnchorPick:true,nativeSpatialDrag:true,nativeXHoverConfirmed:true,hiddenWindow:true,transientSavePreservesSource:true,oneUndoExact:true,oneRedoExact:true,actorsUnchanged:true,closePanelActorGizmo:true},null,2));console.log('Actual app spatial path drag History PASS');app.exit(0);
 }catch(e){console.error(e);app.exit(1)}
});
