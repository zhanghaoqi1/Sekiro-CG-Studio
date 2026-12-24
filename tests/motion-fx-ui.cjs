const {app,BrowserWindow,ipcMain}=require('electron');const path=require('node:path'),fs=require('node:fs/promises'),assert=require('node:assert/strict');
const ROOT=path.resolve(__dirname,'..'),UI_ROOT=process.env.CG_UI_APP_ROOT||ROOT;let saved;
app.setPath('userData',path.join(require('node:os').tmpdir(),'cg-test-camera-path-'+process.pid));app.disableHardwareAcceleration();app.commandLine.appendSwitch('use-angle','swiftshader');app.commandLine.appendSwitch('enable-unsafe-swiftshader');ipcMain.handle('assist:save',(_,p)=>{saved=p;return null});
app.whenReady().then(async()=>{const win=new BrowserWindow({width:1540,height:1080,show:false,webPreferences:{preload:path.join(__dirname,'camera-assist-preload.cjs'),contextIsolation:true,sandbox:true,backgroundThrottling:false,partition:'path-'+Date.now()}});
const js=s=>win.webContents.executeJavaScript(s,true),click=id=>js(`document.getElementById('${id}').click()`),settle=async()=>{await js(`new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))`);await new Promise(r=>setTimeout(r,100))},change=(id,v)=>js(`document.getElementById('${id}').value=${JSON.stringify(v)};document.getElementById('${id}').dispatchEvent(new Event('change'))`),save=async()=>{await click('save');await settle();return saved};
try{
 await win.loadFile(path.join(UI_ROOT,'editor/index.html'));await settle();
 const original=await save();
 await click('add-sway');await settle();
 await change('fx-start-0',12);await change('fx-end-0',72);await change('fx-strength-0',38);
 await click('fx-apply-0');await settle();await click('add-shake');await settle();
 let p=await save(),fx=p.cuts[0].camera.motionFX;
 assert.equal(fx.length,2);assert.equal(fx[0].start,12);assert.equal(fx[0].end,72);assert.equal(fx[0].strength,38);
 assert.deepEqual(p.cuts[0].camera.keys,original.cuts[0].camera.keys);
 await click('undo');await settle();assert.equal((await save()).cuts[0].camera.motionFX.length,1);
 await click('redo');await settle();
 await js("[...document.querySelectorAll('.motionCard button')].find(b=>b.textContent==='关闭').click()");await settle();
 assert.equal((await save()).cuts[0].camera.motionFX[0].enabled,false);
 await js("[...document.querySelectorAll('.motionCard button')].find(b=>b.textContent==='删除').click()");await settle();
 assert.equal((await save()).cuts[0].camera.motionFX[0].kind,'shake');
 console.log('Motion UI PASS');app.exit(0)
}catch(e){console.error(e);app.exit(1)}});
