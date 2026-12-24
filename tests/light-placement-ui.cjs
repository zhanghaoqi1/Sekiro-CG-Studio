const {app,BrowserWindow,ipcMain}=require('electron'),path=require('node:path'),fs=require('node:fs/promises'),assert=require('node:assert/strict');const ROOT=path.resolve(__dirname,'..'),UI_ROOT=process.env.CG_UI_APP_ROOT||ROOT;let saved,data;
app.setPath('userData',path.join(require('node:os').tmpdir(),'cg-native-gparam-ui-'+process.pid));app.disableHardwareAcceleration();app.commandLine.appendSwitch('use-angle','swiftshader');app.commandLine.appendSwitch('enable-unsafe-swiftshader');
ipcMain.handle('native-gparam:save',(_,p)=>{saved=p;return null});ipcMain.handle('native-gparam:run',async(_,q)=>{if(q.command==='capabilities')return {settings:{},ready:{}};assert.equal(q.command,'loadNativeGparam');return {data,cuts:q.project.cuts.map(()=>({groups:Object.fromEntries(data.groups.map(g=>[g.key,{mode:'inherit',profileId:g.profiles[0].id,values:structuredClone(g.profiles[0].values),seedOnly:true}]))}))}});
app.whenReady().then(async()=>{data=JSON.parse(await fs.readFile(path.join(ROOT,'work/native-gparam/inspection.json'),'utf8'));data.schemaVersion=1;data.source={name:'s10_00_0030.gparam.dcx',sha256:'a'.repeat(64),bytesBase64:'R1BBUkFN'};const win=new BrowserWindow({width:1540,height:1050,show:false,webPreferences:{preload:path.join(__dirname,'actor-light-preload.cjs'),contextIsolation:true,sandbox:true,backgroundThrottling:false}});const js=s=>win.webContents.executeJavaScript(s,true),wait=()=>new Promise(r=>setTimeout(r,150)),click=id=>js(`document.getElementById(${JSON.stringify(id)}).click()`),save=async()=>{await click('save');await wait();return structuredClone(saved)};
const set=async(group,key,value,component)=>{await js(`(()=>{const e=document.querySelector('[data-gparam-group="${group}"] input[data-gparam-field="${key}"]${component?'[data-component="'+component+'"]':''}');if(e.type==='checkbox')e.checked=${JSON.stringify(value)};else e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change'))})()`);await wait()};
try{
 await win.loadFile(path.join(UI_ROOT,'editor/index.html'));await wait();await click('nativeGparamLoad');await wait()
 await click('addLight');await wait()
 assert(await js("!!document.querySelector('#actorLightPanel')"),await js("document.body.innerText.slice(-550)"))
 const gl=data.groups.find(g=>g.name==='LightSet')
 await js(`import('./viewport.mjs').then(({Viewport})=>{const orig=Viewport.prototype.update;Viewport.prototype.update=function(...args){window.testView=this;return orig.apply(this,args)}})`)
 await wait();await click('lightPlacement');await wait()
 assert(await js("!!window.testView?.lightEdit?.active && !document.querySelector('#lightHUD').hidden"),await js("document.body.innerText.slice(-500)"))
 await js(`(()=>{const el=document.getElementById('lightTint');el.value='#ffaf70';el.dispatchEvent(new Event('change'));document.getElementById('lightPower').value='2.5';document.getElementById('lightPower').dispatchEvent(new Event('change'))})()`)
 await wait();assert.equal((await save()).cuts[0].actorLights[0].values[6].W,2.5)
 await click('lightFrame');await wait()
 await js(`new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(r))))`)
 await wait()
 const pos=await js(`(()=>{const v=window.testView,ndc=v.proxy.position.clone().project(v.freeCamera),r=v.renderer.domElement.getBoundingClientRect();return {x:Math.round(r.left+(1+ndc.x)*r.width/2),y:Math.round(r.top+(1-ndc.y)*r.height/2)}})()`)
 console.log('handle',pos,await js('document.getElementById("lightReadout").textContent'))
 await fs.writeFile(path.join(ROOT,'work/lightposition16/light.png'),(await win.webContents.capturePage()).toPNG())
 const old=await save()
 const drag=async()=>{await js(`(()=>{const v=window.testView;v.gizmo.dragging=true;v.proxy.position.x+=1.1;v.lightEdit.sync();v.gizmo.dragging=false})()`);await wait()}
 for(const [type,dx] of [['mouseMove',0],['mouseDown',0],['mouseMove',20],['mouseMove',41],['mouseUp',41]]){
  win.webContents.sendInputEvent({type,x:pos.x+dx,y:pos.y,button:'left',clickCount:1,modifiers:type==='mouseMove'&&dx?['leftButtonDown']:[]});await wait()
 }
 const changed=await save()
 assert.notDeepEqual(changed.cuts[0].actorLights[0].values[5],old.cuts[0].actorLights[0].values[5])
 assert.deepEqual(changed.cuts[0].nativeGparam,old.cuts[0].nativeGparam)
 assert.deepEqual(changed.cuts[0].camera,old.cuts[0].camera)
 const select=async(id,v)=>{await js(`(()=>{const x=document.getElementById('${id}');x.value='${v}';x.dispatchEvent(new Event('change'))})()`);await wait()}
 await select('lightSlot',2)
 await click('lightEnable')
 const next=await save()
 assert.notEqual(next.cuts[0].actorLights[0].values[23],old.cuts[0].actorLights[0].values[23])
 await js(`import('three').then(T=>{const v=window.testView;v.ground=new T.Mesh(new T.SphereGeometry(.6),new T.MeshStandardMaterial());v.scene.add(v.ground)})`)
 await select('lightScope','');await drag()
 await js('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))')
 assert(await js('window.testView.lightEdit.materials.size===1 && window.testView.renderer.info.programs.every(p=>p.diagnostics?.runnable!==false)'))
 const scene=await save()
 assert.deepEqual(scene.cuts[0].actorLights,next.cuts[0].actorLights)
 assert.notDeepEqual(scene.cuts[0].nativeGparam.groups[gl.key].values[10],old.cuts[0].nativeGparam.groups[gl.key].values[10])
 assert.deepEqual(scene.cuts[1],old.cuts[1])
 await click('cameraView');await wait();assert(await js("!window.testView.lightEdit.active&&!window.testView.lightEdit.root.visible"))
 await click('undo');await wait();assert.deepEqual((await save()).cuts[0].nativeGparam,old.cuts[0].nativeGparam)
 console.log('Placement UI PASS');app.exit(0)
}catch(e){console.error(e,await js("document.body.innerText.slice(-600)"));app.exit(1)}})
