const {app,BrowserWindow,ipcMain}=require('electron'),path=require('node:path'),fs=require('node:fs/promises'),assert=require('node:assert/strict');const ROOT=path.resolve(__dirname,'..'),UI_ROOT=process.env.CG_UI_APP_ROOT||ROOT;let saved,data;
app.setPath('userData',path.join(require('node:os').tmpdir(),'cg-native-gparam-ui-'+process.pid));app.disableHardwareAcceleration();app.commandLine.appendSwitch('use-angle','swiftshader');app.commandLine.appendSwitch('enable-unsafe-swiftshader');
ipcMain.handle('native-gparam:save',(_,p)=>{saved=p;return null});ipcMain.handle('native-gparam:run',async(_,q)=>{if(q.command==='capabilities')return {settings:{},ready:{}};assert.equal(q.command,'loadNativeGparam');return {data,cuts:q.project.cuts.map(()=>({groups:Object.fromEntries(data.groups.map(g=>[g.key,{mode:'inherit',profileId:g.profiles[0].id,values:structuredClone(g.profiles[0].values),seedOnly:true}]))}))}});
app.whenReady().then(async()=>{data=JSON.parse(await fs.readFile(path.join(ROOT,'work/native-gparam/inspection.json'),'utf8'));data.schemaVersion=1;data.source={name:'s10_00_0030.gparam.dcx',sha256:'a'.repeat(64),bytesBase64:'R1BBUkFN'};const win=new BrowserWindow({width:1540,height:1050,show:false,webPreferences:{preload:path.join(__dirname,'actor-light-preload.cjs'),contextIsolation:true,sandbox:true,backgroundThrottling:false}});const js=s=>win.webContents.executeJavaScript(s,true),wait=()=>new Promise(r=>setTimeout(r,150)),click=id=>js(`document.getElementById(${JSON.stringify(id)}).click()`),save=async()=>{await click('save');await wait();return structuredClone(saved)};
const set=async(group,key,value,component)=>{await js(`(()=>{const e=document.querySelector('[data-gparam-group="${group}"] input[data-gparam-field="${key}"]${component?'[data-component="'+component+'"]':''}');if(e.type==='checkbox')e.checked=${JSON.stringify(value)};else e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change'))})()`);await wait()};
try{
 await win.loadFile(path.join(UI_ROOT,'editor/index.html'));await wait();await click('nativeGparamLoad');await wait()
 await click('addLight');await wait()
 assert(await js("!!document.querySelector('#actorLightPanel')"),await js("document.body.innerText.slice(-550)"))
 const first=await save();assert.equal(first.cuts[0].actorLights[0].actorId,'owner0')
 await js(`(()=>{const x=document.querySelector('#actorLightPanel input[data-gparam-field="6"][data-component="W"]');x.value=2.98;x.dispatchEvent(new Event('change'))})()`)
 assert.equal((await save()).cuts[0].actorLights[0].values[6].W,2.98)
 await js(`(()=>{const x=document.getElementById('frame');x.value=77;x.dispatchEvent(new Event('change'))})()`)
 await click('splitTimeline');await wait()
 assert.deepEqual((await save()).cuts[0].actorLights.map(x=>[x.start,x.duration]),[[0,77],[77,73]])
 await click('addLight');await wait();assert.equal((await save()).cuts[0].actorLights[2].actorId,'owner1')
 assert.equal(await js("document.querySelectorAll('.clip.light').length"),3)
 await js("document.querySelector('.clip.light').scrollIntoView();document.querySelector('#actorLightPanel .gp-row').scrollIntoView();new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))");await wait();
 await fs.writeFile(path.join(ROOT,'work/actorlight16/preview.png'),(await win.webContents.capturePage()).toPNG())
 await js(`Array.from(document.querySelectorAll('#actorLightPanel button')).find(x=>x.textContent==='删除灯光').click()`)
 assert.equal((await save()).cuts[0].actorLights.length,2)
 await click('undo');await wait();assert.equal((await save()).cuts[0].actorLights.length,3)
 console.log('LightSetting UI PASS');app.exit(0)
}catch(e){console.error(e,await js("document.body.innerText.slice(-600)"));app.exit(1)}})
