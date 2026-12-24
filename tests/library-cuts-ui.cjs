const {app,BrowserWindow,ipcMain}=require('electron');
const path=require('node:path'),fs=require('node:fs/promises'),assert=require('node:assert/strict');
const ROOT=path.resolve(__dirname,'..');let saved,picks=0,scans=0,imports=0;
app.setPath('userData',path.join(require('node:os').tmpdir(),'cg-library-cuts-'+process.pid));app.disableHardwareAcceleration();app.commandLine.appendSwitch('use-angle','swiftshader');app.commandLine.appendSwitch('enable-unsafe-swiftshader');
ipcMain.handle('lc:save',(_,p)=>{saved=p;return null});ipcMain.handle('lc:pick',()=>{picks++;return 'D:/missing/c9999.anibnd.dcx'});
ipcMain.handle('lc:run',(_,q)=>{if(q.command==='inspect'){scans++;if(q.path.includes('missing'))throw Error('File not found');return {clips:[{name:'a000_000010.hkx',member:'new.hkx',archive:'D:/Game/chr/c1234.anibnd.dcx'}]}}if(q.command==='importActor'){imports++;return {id:'decoded',source:q.path,member:q.member,character:'c1234',skeleton:{names:['root'],parents:[-1],referencePose:[[0,0,0,0,0,0,1,1,1,1]]},animation:{fps:30,frames:1,samples:[0,0,0,0,0,0,1,1,1,1]},meshes:[]}}return {settings:{}}});
app.whenReady().then(async()=>{
 const win=new BrowserWindow({show:false,width:1540,height:1000,webPreferences:{preload:path.join(__dirname,'library-cuts-preload.cjs'),contextIsolation:true,sandbox:true,backgroundThrottling:false}});
 const js=s=>win.webContents.executeJavaScript(s,true),wait=()=>new Promise(r=>setTimeout(r,200)),click=id=>js(`document.getElementById(${JSON.stringify(id)}).click()`),save=async()=>{await click('save');await wait();return structuredClone(saved)},textClick=label=>js(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent===${JSON.stringify(label)}).click()`);
 try{
  await win.loadFile(path.join(ROOT,'editor/index.html'));await wait();await js(`document.querySelector('#actors .item').click()`);
  await textClick('更换本镜头动作');await wait();assert.equal(picks,0);assert.equal(scans,1);assert.equal(await js(`document.querySelectorAll('#clipsList button').length`),1);
  await js(`document.querySelector('#clipsList button').click()`);await wait();let p=await save();assert.equal(p.actors[0].animationBank,'D:/Game/chr/c1234.anibnd.dcx');assert.deepEqual(p.actors[0].modelMasks,[1]);assert.equal(imports,1);
  await textClick('更换本镜头动作');await wait();assert.equal(scans,1);assert.equal(picks,0);await js(`document.querySelector('#clipsList button').click()`);await wait();assert.equal(imports,1,'existing decoded motion reused');
  await textClick('更换本镜头动作');await wait();await textClick('更换动画库');await wait();assert.equal(picks,1);assert.match(await js(`document.getElementById('modalBody').textContent`),/无法读取动画库.*File not found/s);await click('closeModal');
  await js(`document.getElementById('frame').value=99;document.getElementById('frame').dispatchEvent(new Event('change'))`);await click('deleteCut');await wait();p=await save();assert.deepEqual(p.cuts.map(c=>c.id),['second']);assert.equal(await js(`document.getElementById('frame').value`),'40');
  await click('deleteCut');await wait();assert.match(await js(`document.getElementById('modalBody').textContent`),/至少保留一个分镜/);assert.equal((await save()).cuts.length,1);await click('closeModal');
  await click('undo');await wait();assert.equal((await save()).cuts.length,2);await click('redo');await wait();assert.deepEqual((await save()).cuts.map(c=>c.id),['second']);
  await fs.writeFile(path.join(ROOT,'validation/library-cuts-preview.png'),(await win.webContents.capturePage()).toPNG());
  await fs.writeFile(path.join(ROOT,'validation/library-cuts-ui.json'),JSON.stringify({passed:true,picks,scans,imports,persistedBank:true,cachedScan:true,cachedDecodedMotion:true,modelMasksRetained:true,missingBankRecovery:true,cutDeletionUndoRedo:true,lastCutGuard:true,playheadClamped:true},null,2));
  console.log('Library and cut UI PASS');app.exit(0);
 }catch(e){console.error(e);app.exit(1)}
});
