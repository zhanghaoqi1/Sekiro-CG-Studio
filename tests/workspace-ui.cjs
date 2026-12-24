const {app,BrowserWindow,ipcMain}=require('electron');const path=require('node:path'),fs=require('node:fs/promises'),assert=require('node:assert/strict');
const ROOT=path.resolve(__dirname,'..'),UI_ROOT=process.env.CG_UI_APP_ROOT||ROOT;let saved,picks=[];
app.disableHardwareAcceleration();app.commandLine.appendSwitch('use-angle','swiftshader');app.commandLine.appendSwitch('enable-unsafe-swiftshader');
ipcMain.handle('workspace:save',(_,p)=>{saved=p;return null});ipcMain.handle('workspace:pick',(_,o)=>{picks.push(o);return null});
app.whenReady().then(async()=>{
 const win=new BrowserWindow({width:1540,height:1080,show:false,webPreferences:{preload:path.join(__dirname,'workspace-preload.cjs'),contextIsolation:true,sandbox:true,backgroundThrottling:false}});
 const js=s=>win.webContents.executeJavaScript(s,true),click=id=>js(`document.getElementById('${id}').click()`),settle=async()=>{await js(`new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))`);await new Promise(r=>setTimeout(r,100))};
 const save=async()=>{await click('save');await settle();return saved};
 try{
  await win.loadFile(path.join(UI_ROOT,'editor/index.html'));await settle();
  await js(`document.querySelector('#actors .item').click()`);assert.ok((await js(`document.getElementById('properties').textContent`)).includes('实例名称'));
  await js(`document.querySelector('#cuts .item').click()`);assert.ok((await js(`document.getElementById('properties').textContent`)).includes('分镜名称'),'cut click restores cut inspector');
  await click('importMap');assert.equal(picks.at(-1).purpose,'importGameMap');
  const rect=await js(`(()=>{const r=document.getElementById('ruler').getBoundingClientRect();const clip=document.querySelector('.clip.camera'),px=clip.getBoundingClientRect().width/Number(clip.dataset.timelineDuration);return {x:r.x,y:r.y,px,h:r.height}})()`);
  const a={x:Math.round(rect.x+rect.px*30),y:Math.round(rect.y+rect.h/2)},b={x:Math.round(rect.x+rect.px*60),y:Math.round(rect.y+rect.h/2)};
  for(const e of [{type:'mouseMove',...a},{type:'mouseDown',...a,button:'left',clickCount:1},{type:'mouseMove',...b,button:'left'},{type:'mouseUp',...b,button:'left',clickCount:1}])win.webContents.sendInputEvent({...e,modifiers:['shift']});await settle();
  assert.match(await js(`document.getElementById('rangeReadout').textContent`),/30.*60/);
  await click('batchKeys');await settle();await js(`document.getElementById('batchChannel').value='position'`);await click('generateBatch');await settle();
  const keys=(await save()).cuts[0].camera.keys.position;assert.equal(keys.length,33);assert.deepEqual(keys.find(k=>k.frame===30).value,[3,1.6,-4]);assert.deepEqual(keys.find(k=>k.frame===60).value,[6,1.6,-4]);
  await click('undo');await settle();assert.equal((await save()).cuts[0].camera.keys.position.length,2);await click('redo');await settle();assert.equal((await save()).cuts[0].camera.keys.position.length,33);
  await click('curveTab');await settle();
  const wide=await js(`(()=>{const a=document.getElementById('library').getBoundingClientRect(),b=document.getElementById('viewport').getBoundingClientRect(),c=document.getElementById('inspector').getBoundingClientRect();return a.right<=b.left+1&&b.right<=c.left+1})()`);assert.ok(wide,'workspace panels do not overlap');
  await fs.writeFile(path.join(ROOT,'validation/workspace-preview.png'),(await win.webContents.capturePage()).toPNG());
  win.setSize(1050,730);await settle();const fit=await js(`document.getElementById('curvePanel').getBoundingClientRect().bottom<=innerHeight`);assert.ok(fit,'small-window controls stay reachable');
  await fs.writeFile(path.join(ROOT,'validation/workspace_ui_test.json'),JSON.stringify({passed:true,uiRoot:UI_ROOT,cutInspector:true,mapEntry:true,rangePointerSelection:true,batchKeys:true,undoRedo:true,workspaceLayout:true,minimumWindow:true},null,2));console.log('Workspace UI PASS');app.exit(0);
 }catch(e){console.error(e);app.exit(1)}
});
