const {app,BrowserWindow,ipcMain}=require('electron');const path=require('node:path'),fs=require('node:fs/promises'),assert=require('node:assert/strict');const ROOT=path.resolve(__dirname,'..'),UI_ROOT=process.env.CG_UI_APP_ROOT||ROOT;let saved;ipcMain.handle('workflow:save',(_,p)=>{saved=p;return null});ipcMain.handle('workflow:pick',()=>null);app.disableHardwareAcceleration();app.commandLine.appendSwitch('use-angle','swiftshader');app.commandLine.appendSwitch('enable-unsafe-swiftshader');app.whenReady().then(async()=>{const win=new BrowserWindow({show:false,width:1600,height:1100,webPreferences:{preload:path.join(__dirname,'blend-preload.cjs'),contextIsolation:true,sandbox:true,offscreen:true,backgroundThrottling:false}}),js=s=>win.webContents.executeJavaScript(s,true),wait=()=>new Promise(r=>setTimeout(r,150));const change=async(id,value)=>{await js(`document.getElementById(${JSON.stringify(id)}).value=${JSON.stringify(value)};document.getElementById(${JSON.stringify(id)}).dispatchEvent(new Event('change'))`);await wait()};const save=async()=>{await js(`document.getElementById('save').click()`);await wait();return saved};try{await win.loadFile(path.join(UI_ROOT,'editor/index.html'));await wait();await wait();const run=async script=>{await js(script);await wait()};

const input=(type,x,y)=>win.webContents.sendInputEvent({type,button:'left',clickCount:1,x:Math.round(x),y:Math.round(y)});
const drag=async(selector,n,frames)=>{
 const [x,y,dx,hit]=await js(`(()=>{const el=document.querySelectorAll('${selector}')[${n}],r=el.getBoundingClientRect(),b=el.closest('.clip'),x=r.x+Math.min(20,r.width/2),y=r.y+r.height/2;return [x,y,Math.round(${frames}*b.getBoundingClientRect().width/Number(b.dataset.timelineDuration)),document.elementFromPoint(x,y).className]})()`);
 console.log('drag',selector,x,y,dx,hit);input('mouseMove',x,y);input('mouseDown',x,y);input('mouseMove',x+dx,y);await wait();input('mouseUp',x+dx,y);await wait();
};
await js(`(async()=>{const {Viewport}=await import('./viewport.mjs'); const old=Viewport.prototype.selectCameraTarget;Viewport.prototype.selectCameraTarget=function(...args){window.testView=this;return old.apply(this,args)}})()`);
await run("document.querySelector('#freeView').click()");
await change('frame',36);
await run("document.querySelector('#moveCamera').click()");
assert.equal(await js("testView.editTarget"),'position');
await run("testView.onCameraTransform('position',[91,92,93])");
await run("document.querySelector('#moveFocus').click()");
assert.equal(await js("testView.editTarget"),'focus');
await run("testView.onCameraTransform('focus',[5,6,7])");
await change('observerFov',95);
assert.ok(Math.abs(await js("testView.record().fovH")-95)<.001);
await change('shotFov',73);
let cam=(await save()).cuts[0].camera;
assert.deepEqual(cam.clips[0].camera.keys.position[0].value,[91,92,93]);
assert.deepEqual(cam.focusClips[0].keys.focus[0].value,[5,6,7]);
assert.equal(cam.clips[0].camera.keys.fovH[0].value,73);
assert.ok(Math.abs(await js("testView.record().fovH")-95)<.001);
assert.ok(!cam.keys.position&&!cam.keys.focus&&!cam.keys.fovH);
console.log('paired pasted camera + focus + independent FOV PASS');
await run("document.querySelector('#actors').firstElementChild.click()");
await run("var mode=document.querySelector('option[value=hide]').parentNode;mode.value='hide';mode.dispatchEvent(new Event('change'))");
assert.equal((await save()).cuts[0].actors['actor-0'].hideAfter,true);
for(const [f,want] of [[79,true],[80,false],[88,false],[12,true]]){
 await change('frame',f);assert.equal(await js("testView.groups.get('actor-0').visible"),want,'visibility '+f);
}
console.log('actor hide and scrub PASS');await change('frame',60);
await drag('.clip.camera .handle.start',1,15);
assert.equal((await save()).cuts[0].camera.clips[0].start,15);
await change('frame',60);
await run("document.querySelector('#splitTimeline').click()");
cam=(await save()).cuts[0].camera;
assert.equal(cam.clips.length,2);assert.equal(cam.clips[0].end,60);assert.equal(cam.clips[1].start,60);
await drag('.clip.focus .handle.end',1,-12);
assert.equal((await save()).cuts[0].camera.focusClips[0].end,138);
await change('frame',70);
await run("document.activeElement.blur();document.dispatchEvent(new KeyboardEvent('keydown',{key:'s',code:'KeyS',bubbles:true}))");
cam=(await save()).cuts[0].camera;
assert.equal(cam.focusClips.length,2);assert.equal(cam.focusClips[0].end,70);assert.equal(cam.focusClips[1].start,70);
console.log('camera/focus edge drag, toolbar & shortcut split PASS');
await change('frame',95);
for(const [kind,modifiers] of [['camera',[]],['focus',['shift']]]){
 const [x,y]=await js(`(()=>{const r=document.querySelectorAll('.clip.${kind}')[2].getBoundingClientRect();return [Math.round(r.x+40),Math.round(r.y+r.height/2)]})()`);
 for(const type of ['mouseDown','mouseUp'])win.webContents.sendInputEvent({type,button:'left',x,y,modifiers,clickCount:1});await wait();
}
await run("document.querySelector('#splitTimeline').click()");
cam=(await save()).cuts[0].camera;
assert.equal(cam.clips.length,3);assert.equal(cam.focusClips.length,3);
assert.equal(cam.clips[2].start,95);assert.equal(cam.focusClips[2].start,95);
await run("document.querySelector('#undo').click()");
cam=(await save()).cuts[0].camera;
assert.equal(cam.clips.length,2);assert.equal(cam.focusClips.length,2);
console.log('Shift paired split and atomic undo PASS');
app.exit(0)}catch(e){console.error(e);await fs.writeFile(path.join(ROOT,'validation/reuse-ui-error.png'),(await win.webContents.capturePage()).toPNG());app.exit(1)}});
