process.env.SEKIRO_GAME='D:/Game/Sekiro';
// Run: node node_modules/electron/cli.js tests/window-host-ui.cjs
// Real Electron windows, contextBridge/preload, IPC and filesystem. Only native
// message-box answers and window visibility/page content are substituted.
const electron=require('electron');
const {app,BrowserWindow}=electron;
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),Module=require('node:module');
const ROOT=path.resolve(__dirname,'..');
process.on('uncaughtException',error=>{console.error('UNCAUGHT',error.stack);app.exit(1);});
app.disableHardwareAcceleration();
let response=0,fixture,scratch,main,dialogOwners=[];
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(predicate,label){for(let i=0;i<300;i++){if(await predicate())return;await wait(20);}throw Error('Timeout: '+label);}
async function run(){
 scratch=await fs.mkdtemp(path.join(os.tmpdir(),'cg-host-electron-'));
 function HiddenWindow(options){const win=new BrowserWindow({...options,show:false});win.loadFile=()=>win.loadURL('data:text/html,<meta charset="utf-8"><title>Host IPC integration</title>');return win;}
 const appFacade={whenReady:()=>app.whenReady(),getPath:n=>n==='appData'?scratch:app.getPath(n),setPath:(...args)=>app.setPath(...args),on:(...args)=>app.on(...args),quit:()=>app.quit(),isPackaged:app.isPackaged};
 const boundary={...electron,app:appFacade,BrowserWindow:HiddenWindow,dialog:{...electron.dialog,showErrorBox:(title,error)=>console.error(title,error),showMessageBox:async(owner,options)=>{dialogOwners.push(owner.id);return {response};}}};
 const filename=path.join(ROOT,'desktop/main.cjs'),requireFromMain=Module.createRequire(filename);
 main=new Module(filename);main.filename=filename;main.paths=Module._nodeModulePaths(path.dirname(filename));main.require=name=>name==='electron'?boundary:requireFromMain(name);
 main._compile((await fs.readFile(filename,'utf8'))+'\nmodule.exports={sessions};',filename);
 await app.whenReady();await until(()=>BrowserWindow.getAllWindows().length===1,'host boot');
 const a=BrowserWindow.getAllWindows()[0],js=(win,code)=>win.webContents.executeJavaScript(code,true);
 await until(async()=>await js(a,'typeof window.cg === "object"'),'production preload');
 const dependency=await js(a,`window.cg.run({command:'inspectAudio',soundType:4,id:110100104,map:'m10_00'})`);assert.equal(dependency.event,'m11/m11/p110100104');assert.ok(dependency.runtimeWarnings.length);
 const bId=await js(a,'window.cg.newWindow()');
 const b=BrowserWindow.fromId(bId);assert.ok(b instanceof BrowserWindow);assert.equal(BrowserWindow.getAllWindows().length,2);assert.equal(a.isVisible(),false);assert.equal(b.isVisible(),false);
 await until(async()=>await js(b,'typeof window.cg === "object"'),'second production preload');
 const {newProject}=await import('../editor/core/project.mjs');
 fixture=path.join(ROOT,'tests','.host-electron-'+crypto.randomUUID());await fs.mkdir(fixture);const file=path.join(fixture,'same.scgproj');await fs.writeFile(file,JSON.stringify(newProject()));
 const pa=await js(a,`window.cg.load(${JSON.stringify(file)})`),pb=await js(b,`window.cg.load(${JSON.stringify(file)})`);pa.name='Electron winner';pb.name='stale editor';await js(a,`window.cg.save(${JSON.stringify(pa)})`);
 let stale='';try{await js(b,`window.cg.save(${JSON.stringify(pb)})`);}catch(error){stale=error.message;}assert.match(stale,/修改|冲突|changed/);assert.equal(JSON.parse(await fs.readFile(file,'utf8')).name,'Electron winner');
 await Promise.all([js(a,'window.cg.cancel()'),js(b,'window.cg.cancel()')]);
 const ma=await main.exports.sessions.get(a.webContents.id).manager,mb=await main.exports.sessions.get(b.webContents.id).manager;assert.notEqual(ma,mb);
 let finishB;const taskA=ma.run(async ctx=>new Promise(resolve=>ctx.signal.addEventListener('abort',()=>setTimeout(resolve,10)))),taskB=mb.run(async()=>new Promise(resolve=>finishB=resolve));
 const canceled=await js(a,'window.cg.cancel()');await taskA;assert.equal(canceled.cancelled,1);assert.equal(mb.jobs.size,1);
 await js(a,'window.cg.dirty(true)');assert.equal(await js(b,'window.cg.confirmReplace()'),true);assert.equal(dialogOwners.length,0);assert.equal(await js(a,'window.cg.confirmReplace()'),false);assert.equal(dialogOwners.at(-1),a.id);
 a.close();await until(()=>!main.exports.sessions.get(a.webContents.id).closing,'close canceled');assert.equal(a.isDestroyed(),false);assert.equal(b.isDestroyed(),false);assert.equal(mb.jobs.size,1);
 response=1;let shutDown=false;const closeTask=ma.run(async ctx=>new Promise(resolve=>ctx.signal.addEventListener('abort',()=>setTimeout(()=>{shutDown=true;resolve();},30))));a.close();assert.equal(a.isDestroyed(),false);await closeTask;await until(()=>a.isDestroyed(),'accepted close');assert.equal(shutDown,true);await until(()=>main.exports.sessions.size===1,'closed session cleanup');assert.equal(b.isDestroyed(),false);assert.equal(mb.jobs.size,1);finishB();await taskB;
 console.log(JSON.stringify({ok:true,electron:process.versions.electron,checks:{productionBoot:true,twoNativeHiddenWindows:true,productionPreloadIPC:true,staleSaveRejected:true,independentDirtyAndDialogOwner:true,independentTaskCancellation:true,canceledCloseRetainedWindow:true,acceptedCloseAwaitedTasks:true,otherWindowSurvived:true}},null,2));
}
run().then(()=>finish(0),error=>{console.error(error.stack||error);void finish(1);});
async function finish(code){for(const win of BrowserWindow.getAllWindows())win.destroy();if(fixture)await fs.rm(fixture,{recursive:true,force:true});if(scratch)await fs.rm(scratch,{recursive:true,force:true}).catch(()=>{});app.exit(code);}
