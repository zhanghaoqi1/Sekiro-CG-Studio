const {app,BrowserWindow}=require('electron');
const path=require('node:path'),assert=require('node:assert/strict'),fs=require('node:fs/promises');
app.disableHardwareAcceleration();
app.whenReady().then(async()=>{
 const win=new BrowserWindow({width:1050,height:700,show:false,webPreferences:{offscreen:true,backgroundThrottling:false}});
 win.webContents.on('console-message',event=>console.log(event.message));
 const js=s=>win.webContents.executeJavaScript(s,true),settle=()=>js('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
 try{
  await win.loadFile(path.join(__dirname,'curve-ruler-fixture.html'));await new Promise(r=>setTimeout(r,250));await settle();
  assert.equal(await js('window.ready'),true);
  assert.equal(await js('!!document.getElementById("curveTimeRuler")'),true,'bottom time ruler mounted');
  const initial=await js('JSON.stringify(cut)');
  await js('editor.selection=new Set([90]);editor.active=90;editor.render()');
  const rect=await js('(()=>{const r=editor.timeRuler.canvas.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}})()');
  const coord=async f=>js(`({x:Math.round(${rect.x}+editor.geometry().x(${f})),y:Math.round(${rect.y}+20)})`);
  const mouse=(type,p,button='left')=>win.webContents.sendInputEvent({type,...p,button,clickCount:1});
  let p=await coord(45);mouse('mouseMove',p);mouse('mouseDown',p);await settle();
  assert.equal(await js('frame'),45);
  await js('editor.render()');p=await coord(135);mouse('mouseMove',p);mouse('mouseUp',p);await settle();
  assert.equal(await js('frame'),135,'drag survives re-render');
  assert.equal(await js('editor.timeRuler.canvas.getAttribute("aria-valuenow")'),'135');
  assert.match(await js('editor.timeRuler.readout.textContent'),/135[\s\S]*2\.250/,'frame and seconds readable at project FPS');
  // Cursor-anchored zoom uses exactly the graph transform; ruler has no independent range.
  await js(`(()=>{const g=editor.geometry(),r=editor.canvas.getBoundingClientRect();window.anchor=g.frame(300);editor.canvas.dispatchEvent(new WheelEvent('wheel',{clientX:r.left+300,clientY:r.top+80,deltaY:-300,ctrlKey:true,bubbles:true,cancelable:true}))})()`);await settle();
  assert.ok(await js('Math.abs(editor.geometry().frame(300)-anchor)<1e-8'));
  assert.equal(await js('editor.timeRuler.canvas.dataset.start'),await js('String(editor.state.x[0])'));
  await js('document.getElementById("curveScrollX").scrollLeft+=110');await settle();
  p=await coord(110);mouse('mouseMove',p);mouse('mouseDown',p);mouse('mouseUp',p);await settle();
  assert.equal(await js('frame'),110,'seek agrees with horizontally scrolled curve viewport');
  // Transport updates indicator without invoking expensive curve render.
  await js('window.oldRender=editor.render;editor.render=()=>{throw Error("graph redraw")};frame=120;editor.updatePlayhead();editor.render=oldRender;void 0');
  assert.equal(await js('editor.timeRuler.canvas.getAttribute("aria-valuenow")'),'120');
  assert.equal(await js('Number(editor.playheadOverlay.dataset.x)'),await js('editor.geometry().x(120)'));
  // Cancel clears capture/drag; a subsequent pointer movement cannot seek.
  p=await coord(100);mouse('mouseMove',p);mouse('mouseDown',p);await settle();
  await js('editor.timeRuler.canvas.dispatchEvent(new PointerEvent("pointercancel",{pointerId:1}));window.cancelFrame=frame');
  p=await coord(140);mouse('mouseMove',p);mouse('mouseUp',p);await settle();
  assert.equal(await js('frame'),await js('cancelFrame'));
  await js('editor.state.x=[-90,270];editor.render()');p=await coord(-20);mouse('mouseMove',p);mouse('mouseDown',p);mouse('mouseUp',p);await settle();assert.equal(await js('frame'),0);
  p=await coord(220);mouse('mouseMove',p);mouse('mouseDown',p);mouse('mouseUp',p);await settle();assert.equal(await js('frame'),180);
  assert.equal(await js('JSON.stringify(cut)'),initial,'navigation never changes project keys');
  assert.equal(await js('edits'),0,'navigation never enters edit/history/dirty callback');
  assert.deepEqual(await js('[...editor.selection]'),[90],'navigation preserves curve selection');
  // A cut switch cancels an in-flight seek even if the ruler is re-rendered.
  p=await coord(100);mouse('mouseMove',p);mouse('mouseDown',p);await settle();
  await js('cut={...cut,id:"other",duration:90};frame=30;editor.render()');p=await coord(60);mouse('mouseMove',p);mouse('mouseUp',p);await settle();
  assert.equal(await js('frame'),30,'cut switch cancels previous ruler drag');
  win.setSize(850,650);await js('document.getElementById("curvePanel").style.width="700px"');await settle();
  assert.equal(await js('editor.timeRuler.canvas.clientWidth'),await js('editor.canvas.clientWidth'),'ruler follows graph resize');
  await fs.mkdir(path.join(__dirname,'../validation'),{recursive:true});
  await fs.writeFile(path.join(__dirname,'../validation/curve-bottom-ruler-preview.png'),(await win.webContents.capturePage()).toPNG());
  await fs.writeFile(path.join(__dirname,'../validation/curve-bottom-ruler-ui.json'),JSON.stringify({passed:true,offscreen:true,nativePointerInput:true,anchoredZoom:true,horizontalScroll:true,frameAndSeconds:true,seekClamping:true,rerenderDuringDrag:true,pointerCancel:true,noProjectMutations:true,transportWithoutGraphRedraw:true},null,2));
  console.log('Curve bottom ruler UI PASS');app.exit(0);
 }catch(error){console.error(error);app.exit(1)}
});
