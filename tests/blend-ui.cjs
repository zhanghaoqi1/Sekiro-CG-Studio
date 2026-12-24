const {app,BrowserWindow,ipcMain}=require('electron');const path=require('node:path'),fs=require('node:fs/promises'),assert=require('node:assert/strict');const ROOT=path.resolve(__dirname,'..'),UI_ROOT=process.env.CG_UI_APP_ROOT||ROOT;let saved;ipcMain.handle('workflow:save',(_,p)=>{saved=p;return null});ipcMain.handle('workflow:pick',()=>null);app.setPath('userData',path.join(ROOT,'validation','blend-profile'));app.disableHardwareAcceleration();app.commandLine.appendSwitch('use-angle','swiftshader');app.commandLine.appendSwitch('enable-unsafe-swiftshader');app.whenReady().then(async()=>{const win=new BrowserWindow({show:false,width:1600,height:1100,webPreferences:{preload:path.join(__dirname,'blend-preload.cjs'),contextIsolation:true,sandbox:true,offscreen:true,backgroundThrottling:false}}),js=s=>win.webContents.executeJavaScript(s,true),wait=()=>new Promise(r=>setTimeout(r,150));const change=async(id,value)=>{await js(`document.getElementById(${JSON.stringify(id)}).value=${JSON.stringify(value)};document.getElementById(${JSON.stringify(id)}).dispatchEvent(new Event('change'))`);await wait()};const save=async()=>{await js(`document.getElementById('save').click()`);await wait();return saved};try{await win.loadFile(path.join(UI_ROOT,'editor/index.html'));for(let n=0;n<40;n++){await wait();if(await js("!!document.querySelector('.clip.actor .handle.start') && document.getElementById('busy').hidden"))break}await wait();const run=async script=>{await js(script);await wait()};
const input=(type,x,y)=>win.webContents.sendInputEvent({type,button:'left',clickCount:1,x:Math.round(x),y:Math.round(y)});
const drag=async(selector,n,frames)=>{
 const [x,y,dx,hit]=await js(`(()=>{const el=document.querySelectorAll('${selector}')[${n}],r=(el.scrollIntoView({block:'nearest',inline:'nearest'}),el.getBoundingClientRect()),b=el.closest('.clip'),x=r.x+Math.min(20,r.width/2),y=r.y+r.height/2;return [x,y,Math.round(${frames}*b.getBoundingClientRect().width/Number(b.dataset.timelineDuration)),document.elementFromPoint(x,y).className]})()`);
 console.log('drag',selector,x,y,dx,hit);input('mouseMove',x,y);input('mouseDown',x,y);input('mouseMove',x+dx,y);await wait();input('mouseUp',x+dx,y);await wait();
};
// Left trim keeps the right edge at 80. Start the new action at 65 to retain a 15-frame blend.
await drag('.clip.actor .handle.start',0,20);
const track=async()=>(await save()).cuts[0].actors['actor-0'];
let b=await track();assert.equal(b.start,20);assert.equal(b.sourceStart,20);assert.equal(b.end,80);
await change('frame',65);await run("document.querySelector('#actors .item').click()");
await run("[...document.querySelectorAll('#properties button')].find(b=>b.textContent.includes('添加动作到当前帧')).click()");
await run("document.querySelector('[data-add-action]').click()");
b=await track();assert.equal(b.clips[0].start,65);
assert.ok((await js("document.querySelector('.blendBand').textContent")).includes('15'));
await drag('.clip.actor',1,-10);
b=await track();assert.equal(b.clips[0].start,55);assert.equal(b.clips[0].sourceStart,0);
assert.ok((await js("document.querySelector('.blendBand').textContent")).includes('25'));
await fs.writeFile(path.join(ROOT,'validation/blend-ui.png'),(await win.webContents.capturePage()).toPNG());
await run("document.querySelector('#cuts .item').click()");
const setBlur=async value=>{
 await run(`(()=>{const e=[...document.querySelectorAll('#properties label')].find(l=>l.textContent.startsWith('景深预览强度')).querySelector('input');e.value=${value};e.dispatchEvent(new Event('change'))})()`);
 assert.equal(await js("[...document.querySelectorAll('#properties label')].find(l=>l.textContent.startsWith('景深预览强度')).querySelector('input').value"),String(value));
};
const pixels=async()=>{await wait();await wait();return (await win.webContents.capturePage({x:360,y:420,width:720,height:340})).toBitmap()};
await setBlur(0);const sharp=await pixels();
await setBlur(84);const blurred=await pixels();
await drag('.clip.camera',1,0);await setBlur(23);const medium=await pixels();
await drag('.clip.focus',1,0);await setBlur(0);const clear=await pixels();
const diff=(a,b)=>a.reduce((n,v,i)=>n+(v!==b[i]?1:0),0);
console.log('preview changed channels',diff(sharp,blurred),diff(medium,blurred),diff(sharp,clear));
assert.ok(diff(sharp,blurred)>100);assert.ok(diff(medium,blurred)>100);assert.ok(diff(sharp,clear)<100);
await run(`(()=>{const [a,b]=document.querySelectorAll('#cuts .item'),r=b.getBoundingClientRect(),dt=new DataTransfer();for(const [node,type]of [[a,'dragstart'],[b,'dragover'],[b,'drop']])node.dispatchEvent(new DragEvent(type,{dataTransfer:dt,clientY:r.bottom-2,bubbles:true,cancelable:true}))})()`);
let doc=await save();assert.deepEqual(doc.cuts.map(c=>c.id),['other','cut-workflow']);assert.deepEqual(doc.cuts.map(c=>c.name),['cut0010','cut0020']);
await run("document.querySelector('#undo').click()");assert.equal((await save()).cuts[0].id,'cut-workflow');
console.log('Blend / trim / DOF / sort / undo UI PASS');app.exit(0)}catch(e){console.error(e);await fs.writeFile(path.join(ROOT,'validation/blend-ui-error.png'),(await win.webContents.capturePage()).toPNG());app.exit(1)}});
