const nativeGizmoXTarget=require('./native-gizmo-target.cjs');
const {app,BrowserWindow,ipcMain}=require('electron');
const path=require('node:path'),assert=require('node:assert/strict'),fs=require('node:fs/promises');
const ROOT=path.resolve(__dirname,'..');
app.disableHardwareAcceleration();app.commandLine.appendSwitch('use-angle','swiftshader');app.commandLine.appendSwitch('enable-unsafe-swiftshader');ipcMain.handle('assist:save',()=>null);
app.whenReady().then(async()=>{
 const win=new BrowserWindow({width:1200,height:850,show:false,webPreferences:{preload:path.join(__dirname,'camera-assist-preload.cjs'),contextIsolation:true,sandbox:true,backgroundThrottling:false,offscreen:true}});
 const js=s=>win.webContents.executeJavaScript(s,true),settle=()=>new Promise(r=>setTimeout(r,120));
 try{
  await win.loadFile(path.join(ROOT,'editor/index.html'));await settle();
  await js(`(async()=>{const {Viewport}=await import('./viewport.mjs');const {createCameraPath}=await import('./core/camera-path.mjs');const {pathScenePosition,pathWorldPosition}=await import('./camera-path-view.mjs');window.pathWorldPosition=pathWorldPosition;window.pathScenePosition=pathScenePosition;const host=document.createElement('div');host.style='position:fixed;inset:0;z-index:99999;background:black';document.body.append(host);const panel=document.createElement('div');panel.id='testMonitor';panel.style='position:absolute;right:16px;bottom:16px;width:300px;height:168.75px;pointer-events:none';host.append(panel);const old=document.getElementById('pathCameraPreview');if(old)old.id='originalMonitor';panel.id='pathCameraPreview';window.v=new Viewport(host);window.p={anchor:[100,20,-50],assets:{},actors:[],ground:null};window.c={duration:100,actors:{},camera:{position:[100,22,-54],rotation:[0,1,0,0],fovH:55,focus:[100,21,-50],keys:{},path:createCameraPath([[98,21,-50],[100,22,-49],[102,21,-50]],{start:0,end:100})}};await v.prepare(p);v.update(p,c,50);v.setPathEditing(true);v.framePath('perspective');window.moves=[];window.actorMoves=0;v.onPathMove=(s,w)=>{moves.push({s,w});c.camera.path=window.movedPath;};v.onTransform=()=>actorMoves++;window.loop=()=>{v.update(p,c,50);requestAnimationFrame(loop)};loop()})()`);await settle();
  assert.equal(await js(`v.pathView.markers.length`),7);
  const hit=await js(`(()=>{const marker=v.pathView.markers.find(m=>m.userData.pathSelection.handle==='position'&&m.userData.pathSelection.pointId===c.camera.path.points[1].id);const q=marker.position.clone().project(v.freeCamera),r=v.renderer.domElement.getBoundingClientRect();return {x:Math.round(r.x+(q.x+1)*r.width/2),y:Math.round(r.y+(1-q.y)*r.height/2)}})()`);
  for(const e of [{type:'mouseMove',...hit},{type:'mouseDown',...hit,button:'left',clickCount:2},{type:'mouseUp',...hit,button:'left',clickCount:2}])win.webContents.sendInputEvent(e);await settle();
  assert.equal(await js(`v.pathSelection?.pointId`),await js(`c.camera.path.points[1].id`),'native double click picks anchor');
  // Find a visible translation axis in screen space, then use native pointer input.
  const drag=await js(`(${nativeGizmoXTarget.toString()})(v)`);assert.equal(drag.axis,'X','rounded start pixel resolves to X shaft');assert.equal(drag.uncovered,true,'gizmo shaft remains accessible beside path panel');
  win.webContents.sendInputEvent({type:'mouseMove',...drag.start});await settle();assert.equal(await js(`v.gizmo.axis`),'X','native pointer hover selects X shaft');win.webContents.sendInputEvent({type:'mouseDown',...drag.start,button:'left',clickCount:1});await settle();assert.equal(await js(`v.gizmo.axis`),'X','native drag starts on X shaft');win.webContents.sendInputEvent({type:'mouseMove',...drag.end});await settle();
  assert.equal(await js(`moves.length`),0,'no history commit during native drag');
  assert.equal(await js(`!!v.previewPath`),true,'native drag creates transient cloned path');
  await js(`window.movedPath=v.previewPath`);
  win.webContents.sendInputEvent({type:'mouseUp',...drag.end,button:'left',clickCount:1});await settle();
  assert.equal(await js(`moves.length`),1,'one callback per native release');assert.equal(await js(`actorMoves`),0);
  assert.deepEqual(await js(`moves[0].w`),await js(`c.camera.path.points[1].position`),'world coordinates match editable path');
  assert.deepEqual(await js(`pathWorldPosition(pathScenePosition([101,25,-42],p.anchor),p.anchor)`),[101,25,-42]);
  for(const kind of ['top','side','perspective'])assert.equal(await js(`v.framePath('${kind}');v.freeCamera.isPerspectiveCamera`),true);
  // Capture state immediately around the monitor, before the next animation tick.
  assert.equal(await js(`(()=>{const render=v.renderer.render.bind(v.renderer);let observed=false;v.renderer.render=(scene,camera)=>{observed=camera===v.camera&&camera.aspect===16/9&&!v.pathLine.visible&&!v.pathView.group.visible&&!v.target.visible&&!v.gizmo.getHelper().visible;return render(scene,camera)};try{v.renderPathPreview()}finally{v.renderer.render=render}return observed})()`),true,'monitor renders shot camera with guides hidden');
  assert.equal(await js(`(async()=>{const {Vector4}=await import('three');const aspect=v.camera.aspect,fov=v.camera.fov,b=v.renderer.getViewport(new Vector4()).toArray(),visibility=v.pathLine.visible;v.renderPathPreview();return aspect===v.camera.aspect&&fov===v.camera.fov&&JSON.stringify(b)===JSON.stringify(v.renderer.getViewport(new Vector4()).toArray())&&visibility===v.pathLine.visible&&!v.renderer.getScissorTest()})()`),true,'monitor restores renderer and camera state');
  await fs.mkdir(path.join(ROOT,'validation'),{recursive:true});await fs.writeFile(path.join(ROOT,'validation/path-view-preview.png'),(await win.webContents.capturePage()).toPNG());console.log('Spatial path viewport native drag PASS');app.exit(0);
 }catch(e){console.error(e);app.exit(1)}
});
