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
 await win.loadFile(path.join(UI_ROOT,'editor/index.html'));await settle();const before=await save();
 assert(await js(`!!document.getElementById('sceneTransform')&&!!document.getElementById('nativeGparamPanel')`));
 await js(`document.getElementById('frame').value=20;document.getElementById('frame').dispatchEvent(new Event('change'))`);await click('addSound');await settle();let p=await save();assert.equal(p.cuts[0].events.length,2);
 const overlap=await js(`(()=>{const l=document.querySelector('[data-cue-track-id="cue-default-sound"] .lane');return [...l.querySelectorAll('.clip')].map(e=>e.style.top)})()`);assert.equal(new Set(overlap).size,2,'overlaps independently stacked in actual timeline');
 await js(`document.querySelector('[data-add-cue-track="sound"]').click()`);await settle();await click('addSound');await settle();p=await save();const added=p.cuts[0].events.at(-1),tracks=p.cuts[0].eventTracks;assert.equal(tracks.filter(t=>t.kind==='sound').length,2);assert.notEqual(added.trackId,'cue-default-sound');assert.equal(tracks.find(t=>t.id===added.trackId).kind,'sound');
 const movedBefore=structuredClone(p);await js(`{const s=document.querySelector('select[aria-label="声音或特效显示轨道"]');s.value='cue-default-sound';s.dispatchEvent(new Event('change'))}`);await settle();p=await save();assert.equal(p.cuts[0].events.at(-1).trackId,'cue-default-sound');await click('undo');await settle();assert.deepEqual(await save(),movedBefore,'track reassignment has one undo');
 await js(`document.querySelector('[data-add-cue-track="fx"]').click()`);await settle();await click('addFX');await settle();p=await save();assert.equal(p.cuts[0].eventTracks.filter(t=>t.kind==='fx').length,2);assert.notEqual(p.cuts[0].events.at(-1).trackId,'cue-default-fx');assert.equal(p.cuts[0].events.at(-2).trackId,added.trackId,'sound/fx active row states independent');
 await js(`document.getElementById('timelineScroll').scrollTop=99999`);await settle();await fs.mkdir(path.join(ROOT,'validation'),{recursive:true});await fs.writeFile(path.join(ROOT,'validation/cue-tracks-app-ui.png'),(await win.webContents.capturePage()).toPNG());await fs.writeFile(path.join(ROOT,'validation/cue-tracks-app-ui.json'),JSON.stringify({passed:true,uiRoot:UI_ROOT,actualApplication:true,overlappingCuesIndependentlyVisible:true,addSoundAndFxTracks:true,activeTrackCreation:true,trackSelectorUndo:true},null,2));console.log('Actual app cue tracks PASS');app.exit(0)
 }catch(e){console.error(e);app.exit(1)}
});
