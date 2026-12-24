const {app,BrowserWindow,ipcMain}=require('electron');
const path=require('node:path'),fs=require('node:fs/promises'),assert=require('node:assert/strict');
const ROOT=path.resolve(__dirname,'..'),UI_ROOT=process.env.CG_UI_APP_ROOT||ROOT;let saved;
app.setPath('userData',path.join(require('node:os').tmpdir(),'cg-independent-axis-'+process.pid));app.disableHardwareAcceleration();app.commandLine.appendSwitch('use-angle','swiftshader');app.commandLine.appendSwitch('enable-unsafe-swiftshader');
ipcMain.handle('workflow:save',(_,p)=>{saved=p;return null});ipcMain.handle('workflow:pick',()=>null);
app.whenReady().then(async()=>{
 const w=new BrowserWindow({width:1540,height:1080,show:false,webPreferences:{preload:path.join(__dirname,'workflow-preload.cjs'),contextIsolation:true,sandbox:true,offscreen:true,backgroundThrottling:false}});
 const js=s=>w.webContents.executeJavaScript(s,true),wait=()=>new Promise(r=>setTimeout(r,120)),click=id=>js(`document.getElementById('${id}').click()`);
 const save=async()=>{await click('save');await wait();return structuredClone(saved)};
 const input=async n=>{await js(`document.getElementById('zoom').value=${n};document.getElementById('zoom').dispatchEvent(new Event('input'))`);await wait()};
 const pointer=(type,p)=>w.webContents.sendInputEvent({type,...p,button:'left',...(type==='mouseMove'?{}:{clickCount:1})});
 const sound=()=>js(`(()=>{const b=document.querySelector('.clip.sound'),r=b.getBoundingClientRect(),l=b.parentElement.getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2),width:r.width,left:r.left,lane:l.left}})()`);
 try{
  await w.loadFile(path.join(UI_ROOT,'editor/index.html'));await wait();await wait();
  const original=await save();const name=await js("document.getElementById('projectName').textContent");
  await input(.5);await js("document.getElementById('timelineScroll').scrollLeft=0;document.getElementById('timelineScroll').scrollTop=99999");await wait();
  let b=await sound();assert.ok(Math.abs(b.width-60)<1);assert.ok(Math.abs(b.left-b.lane-40)<1);
  await input(2);await js("document.getElementById('timelineScroll').scrollLeft=0");await wait();b=await sound();assert.ok(Math.abs(b.width-240)<1);assert.ok(Math.abs(b.left-b.lane-160)<1);
  assert.deepEqual(await save(),original,'zoom and scrolling cannot change serialized project');assert.equal(await js("document.getElementById('projectName').textContent"),name);
  const beforeExtent=await js("document.getElementById('timeline').offsetWidth");
  await js("const axisScroll=document.getElementById('timelineScroll');axisScroll.scrollLeft=axisScroll.scrollWidth-axisScroll.clientWidth");await wait();
  assert.ok(await js("document.getElementById('timeline').offsetWidth")>beforeExtent);
  assert.ok(await js("Math.abs(document.querySelector('.ruler').getBoundingClientRect().top-document.getElementById('timelineScroll').getBoundingClientRect().top)<2"));
  assert.ok(await js("Math.abs(document.querySelector('.trackTitle').getBoundingClientRect().left-document.getElementById('timelineScroll').getBoundingClientRect().left)<2"));
  await click('fitTimeline');await wait();assert.equal(await js("document.getElementById('timelineScroll').scrollLeft"),0);
  assert.ok(await js("(()=>{const a=document.querySelector('.timelineCutEnd').getBoundingClientRect(),s=document.getElementById('timelineScroll').getBoundingClientRect();return a.left>s.left&&a.left<s.right})()"));
  await input(1);await js("document.getElementById('timelineScroll').scrollLeft=0");await wait();b=await sound();
  pointer('mouseMove',b);pointer('mouseDown',b);await wait();
  await js("document.getElementById('timelineScroll').scrollLeft+=80");await wait();
  assert.equal(await js("document.querySelector('.clip.sound').hasPointerCapture(1)"),true,'view navigation retains active drag DOM');
  pointer('mouseUp',b);await wait();assert.equal((await save()).cuts[0].events[0].start,40,'scrolling 80px during drag moves by twenty frames');
  await click('undo');await wait();assert.deepEqual(await save(),original);
  // Extending the canvas while a word is captured cannot destroy it or mutate duration.
  await js("document.getElementById('timelineScroll').scrollLeft=0;document.getElementById('timelineScroll').scrollTop=99999");await wait();b=await sound();pointer('mouseMove',b);pointer('mouseDown',b);await wait();
  await js("const endScroll=document.getElementById('timelineScroll');endScroll.scrollLeft=endScroll.scrollWidth-endScroll.clientWidth");await wait();
  assert.equal(await js("document.querySelector('.clip.sound').hasPointerCapture(1)"),true);pointer('mouseUp',b);await wait();
  const moved=await save();assert.equal(moved.cuts[0].duration,150);assert.equal(moved.cuts[0].events[0].start,120);
  await click('undo');await wait();assert.deepEqual(await save(),original);
  await click('fitTimeline');await wait();await fs.writeFile(path.join(ROOT,'validation/timeline-independent-ui.png'),(await w.webContents.capturePage()).toPNG());
  await fs.writeFile(path.join(ROOT,'validation/timeline-independent-ui.json'),JSON.stringify({passed:true,uiRoot:UI_ROOT,independentView:true,unchangedProjectAndDuration:true,pixelGeometry:true,scrollDuringDrag:true,growthPreservesPointerCapture:true,undoExact:true,pinnedTitleAndRuler:true},null,2));
  console.log('Integrated independent timeline UI PASS');w.destroy();app.exit(0);
 }catch(e){console.error(e);await fs.writeFile(path.join(ROOT,'validation/timeline-independent-failure.png'),(await w.webContents.capturePage()).toPNG());w.destroy();app.exit(1)}
});
