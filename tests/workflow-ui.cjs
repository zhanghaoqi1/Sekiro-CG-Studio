const {app,BrowserWindow,ipcMain}=require('electron');
const path=require('node:path'),fs=require('node:fs/promises'),assert=require('node:assert/strict');
const ROOT=path.resolve(__dirname,'..'),UI_ROOT=process.env.CG_UI_APP_ROOT||ROOT;let saved,picks=[];
app.disableHardwareAcceleration();app.commandLine.appendSwitch('use-angle','swiftshader');app.commandLine.appendSwitch('enable-unsafe-swiftshader');
ipcMain.handle('workflow:save',(_,p)=>{saved=p;return null});ipcMain.handle('workflow:pick',(_,o)=>{picks.push(o);return null});
app.whenReady().then(async()=>{
 const win=new BrowserWindow({width:1540,height:1080,show:false,webPreferences:{preload:path.join(__dirname,'workflow-preload.cjs'),contextIsolation:true,sandbox:true,backgroundThrottling:false,offscreen:true}});
 win.webContents.on('console-message',(_event,...args)=>{if(args[0]===3)console.error('RENDER',JSON.stringify(args))});
 const js=code=>win.webContents.executeJavaScript(code,true),click=id=>js(`document.getElementById(${JSON.stringify(id)}).click()`),wait=()=>new Promise(r=>setTimeout(r,100));
 const settle=async()=>{await js(`new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))`);await wait()};
 const save=async()=>{await click('save');await wait();return saved};
 async function drag(a,b){win.webContents.sendInputEvent({type:'mouseMove',...a});win.webContents.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,...a});win.webContents.sendInputEvent({type:'mouseMove',...b,button:'left'});win.webContents.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,...b});await settle()}
 const rect=async selector=>js(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()`);
 try{
  await win.loadFile(path.join(UI_ROOT,'editor/index.html'));await settle();await click('fitTimeline');await settle();
  await js(`document.getElementById('timelineScroll').scrollTop=200`);await settle();
  const sticky=await js(`(()=>{const row=document.querySelector('.ruler').getBoundingClientRect(),box=document.getElementById('timelineScroll').getBoundingClientRect();return Math.abs(row.top-box.top)<2})()`);
  assert.equal(sticky,true,'timeline ruler remains pinned while tracks scroll');
  const ruler=await rect('#ruler');ruler.w=(await rect('.timelineCutEnd')).x-ruler.x;await drag({x:Math.round(ruler.x+ruler.w*.2),y:Math.round(ruler.y+ruler.h/2)},{x:Math.round(ruler.x+ruler.w*.7),y:Math.round(ruler.y+ruler.h/2)});
  assert.ok(Math.abs(Number(await js(`document.getElementById('frame').value`))-105)<=1,'drag ruler continuously scrubs');
  assert.equal(await js(`!!document.getElementById('cutDuration')`),true);
  await js(`document.getElementById('cutDuration').value=240;document.getElementById('cutDuration').dispatchEvent(new Event('change'))`);await settle();
  assert.equal((await save()).cuts[0].duration,240);
  await click('undo');await settle();assert.equal((await save()).cuts[0].duration,150);
  await js(`document.getElementById('timelineScroll').scrollTop=99999`);await settle();
  let lane=await rect('.clip.sound');let handle=await rect('.clip.sound .handle.start');
  await drag({x:Math.round(handle.x+handle.w/2),y:Math.round(handle.y+handle.h/2)},{x:Math.round(handle.x+handle.w/2+lane.w/3),y:Math.round(handle.y+handle.h/2)});
  let cue=(await save()).cuts[0].events[0];assert.ok(Math.abs(cue.start-30)<=1);assert.equal(cue.start+cue.duration,50);
  handle=await rect('.clip.sound .handle.end');await drag({x:Math.round(handle.x+handle.w/2),y:Math.round(handle.y+handle.h/2)},{x:Math.round(handle.x+handle.w/2+lane.w/3),y:Math.round(handle.y+handle.h/2)});
  cue=(await save()).cuts[0].events[0];assert.ok(Math.abs(cue.start+cue.duration-60)<=1);
  await click('importCG');await click('addActor');assert.equal(picks[0].purpose,'importCG');assert.equal(picks[1].purpose,'addActor');
  await click('newCut');await wait();assert.equal(await js(`!!document.getElementById('newCutDuration')`),true);
  assert.equal(await js(`document.getElementById('newCutMode').value`),'blank');
  await js(`document.getElementById('newCutDuration').value=220`);await click('confirmNewCut');await settle();const blank=(await save()).cuts[1];assert.equal(blank.duration,220);assert.deepEqual(blank.actors,{});assert.deepEqual(blank.events,[]);assert.deepEqual(blank.camera.keys,{});assert.equal(blank.nativeCutIndex,undefined);
  await click('freeView');await click('moveCamera');await settle();
  assert.equal(await js(`document.getElementById('moveCamera').getAttribute('aria-pressed')`),'true');
  await click('moveFocus');await settle();assert.equal(await js(`document.getElementById('moveFocus').getAttribute('aria-pressed')`),'true');
  await js(`(async()=>{const {Viewport}=await import('./viewport.mjs');const update=Viewport.prototype.update;Viewport.prototype.update=function(...args){if(this.el.id==='viewport')window.actualWorkflowViewport=this;return update.apply(this,args)}})()`);await settle();
  async function gizmoPointFor(name){return js(`(()=>{const v=window.${name};v.scene.updateMatrixWorld(true);const m=v.gizmo._gizmo.picker.translate.children.find(m=>m.name==='X');const r=v.renderer.domElement.getBoundingClientRect();const pt=m.position.clone();m.geometry.computeBoundingBox();m.geometry.boundingBox.getCenter(pt);pt.applyMatrix4(m.matrixWorld).project(v.freeCamera);return {x:Math.round(r.x+(pt.x+1)*r.width/2),y:Math.round(r.y+(1-pt.y)*r.height/2)}})()`)}
  for(const [tool,property]of [['moveCamera','position'],['moveFocus','focus']]){
   await click(tool);await settle();const pt=await gizmoPointFor('actualWorkflowViewport');await drag(pt,{x:pt.x+45,y:pt.y});
   const keys=(await save()).cuts[1].camera.keys[property];assert.ok(keys?.length,'drag records a current-frame '+property+' key');assert.equal(keys[0].frame,0);
   await click('undo');await settle();assert.equal((await save()).cuts[1].camera.keys[property]?.length||0,0,'one undo restores the pre-drag camera');
  }
  // Test the real Three.js gizmo with a separate viewport, with a nonzero map anchor.
  await js(`(async()=>{window.workflowViewport=await (async()=>{const {Viewport}=await import('./viewport.mjs');const el=document.createElement('div');el.style.cssText='position:fixed;inset:80px 320px 320px 250px;z-index:20';document.body.append(el);const v=new Viewport(el);const p={anchor:[100,5,200],actors:[],assets:{},cuts:[]};const c={id:'gizmo',duration:150,actors:{},camera:{position:[100,6.6,196],rotation:[0,1,0,0],focus:[100,6,200],fovH:55,keys:{}}};await v.prepare(p);v.setFree(true);v.update(p,c,0);v.onCameraTransform=(property,value)=>{window.workflowTransform={property,value}};v.selectCameraTarget('focus');v.update(p,c,0);window.workflowStandalone={p,c};return v})()})()`);
  await settle();
  const gizmoPoint=await js(`(()=>{const v=window.workflowViewport;v.scene.updateMatrixWorld(true);const m=v.gizmo._gizmo.picker.translate.children.find(m=>m.name==='X');const r=v.renderer.domElement.getBoundingClientRect();const T=m.position.constructor;const pt=new T();m.geometry.computeBoundingBox();m.geometry.boundingBox.getCenter(pt);pt.applyMatrix4(m.matrixWorld).project(v.freeCamera);return {x:Math.round(r.x+(pt.x+1)*r.width/2),y:Math.round(r.y+(1-pt.y)*r.height/2)}})()`);
  await drag(gizmoPoint,{x:gizmoPoint.x+55,y:gizmoPoint.y});
  const transform=await js(`window.workflowTransform`),proxy=await js(`window.workflowViewport.proxy.position.toArray()`);assert.equal(transform.property,'focus');assert.ok(Math.hypot(transform.value[0]-100,transform.value[1]-6,transform.value[2]-200)>.001,'native gizmo moves focus');
  assert.deepEqual(transform.value,[100+proxy[0],5+proxy[1],200-proxy[2]],'map anchor and Z reflection are applied exactly once');
  await js(`window.workflowViewport.el.remove()`);await settle();
  await fs.writeFile(path.join(ROOT,'validation/workflow-preview.png'),(await win.webContents.capturePage()).toPNG());
  await fs.writeFile(path.join(ROOT,'validation/workflow_ui_test.json'),JSON.stringify({passed:true,uiRoot:UI_ROOT,stickyRuler:true,dragScrub:true,duration:true,dualTrim:true,pickerPurposes:true,newCutDuration:true,cameraFocusTools:true,nativeFocusGizmo:true},null,2));
  console.log('Workflow UI PASS');app.exit(0);
 }catch(e){console.error(e);app.exit(1)}
});
