const {app,BrowserWindow}=require('electron');
const path=require('node:path'),assert=require('node:assert/strict');
app.setPath('userData',path.join(require('node:os').tmpdir(),'cg-timeline-view-'+process.pid));app.disableHardwareAcceleration();
app.whenReady().then(async()=>{
 const win=new BrowserWindow({width:1100,height:650,show:false,webPreferences:{backgroundThrottling:false,offscreen:true}});
 const js=s=>win.webContents.executeJavaScript(s,true),settle=()=>new Promise(r=>setTimeout(r,100));
 try{
  await win.loadFile(path.join(__dirname,'timeline-view-fixture.html'));for(let i=0;i<30&&!await js('!!window.ready');i++)await settle();assert.equal(await js('window.ready'),true);
  await settle();const initial=await js('({extent:axis.extent,width:axis.width,ppf:axis.pixelsPerFrame,cut:JSON.stringify(cut),project:JSON.stringify(project),changes})');
  assert.ok(initial.extent>=3600);assert.equal(initial.ppf,4);
  await js("document.getElementById('timelineScroll').scrollLeft=2000;document.getElementById('timelineScroll').scrollTop=75");await settle();
  const before=await js("(()=>{const s=document.getElementById('timelineScroll'),r=s.getBoundingClientRect();return {frame:axis.frameAt(r.left+600),top:s.scrollTop,title:document.querySelector('.trackTitle').getBoundingClientRect().left,left:r.left}})()");
  await js('axis.setZoom(2.75,600)');await settle();
  const after=await js("(()=>{const s=document.getElementById('timelineScroll'),r=s.getBoundingClientRect();return {frame:axis.frameAt(r.left+600),top:s.scrollTop,title:document.querySelector('.trackTitle').getBoundingClientRect().left}})()");
  assert.ok(Math.abs(before.frame-after.frame)<.1);assert.equal(after.top,before.top);assert.ok(Math.abs(after.title-before.left)<1);
  const grew=await js("(()=>{const s=document.getElementById('timelineScroll');window.oldExtent=axis.extent;s.scrollLeft=s.scrollWidth-s.clientWidth;return oldExtent})()");await settle();console.log('GROW',grew,await js("({extent:axis.extent,width:axis.width,scroll:document.getElementById('timelineScroll').scrollLeft,sw:document.getElementById('timelineScroll').scrollWidth,cw:document.getElementById('timelineScroll').clientWidth})"));assert.ok(await js('axis.extent')>grew);
  await js("axis.fitCut()");await settle();const fit=await js("({end:axis.position(cut.duration),width:document.getElementById('timelineScroll').clientWidth,scroll:document.getElementById('timelineScroll').scrollLeft})");assert.equal(fit.scroll,0);assert.ok(Math.abs(fit.end-fit.width+40)<1);
  const point=await js("(()=>{const r=document.getElementById('timelineScroll').getBoundingClientRect();return {x:Math.round(r.left+600),y:Math.round(r.top+50),frame:axis.frameAt(r.left+600),zoom:axis.zoom}})()");
  win.webContents.sendInputEvent({type:'mouseWheel',x:point.x,y:point.y,deltaY:100,deltaX:0,modifiers:['control'],canScroll:true});await settle();
  assert.notEqual(await js('axis.zoom'),point.zoom,'native Ctrl+wheel changes zoom');assert.ok(Math.abs(await js(`axis.frameAt(${point.x})`)-point.frame)<.2,'native zoom anchors mouse frame');
  await js('axis.setZoom(.05,600)');assert.equal(await js('axis.zoom'),.05);await js('axis.setZoom(100,600)');assert.equal(await js('axis.zoom'),100);
  assert.equal(await js('JSON.stringify(cut)'),initial.cut);assert.equal(await js('JSON.stringify(project)'),initial.project);
  assert.ok(await js("document.querySelectorAll('.timelineTick').length")<100);
  win.setSize(1700,650);await settle();assert.equal(await js('axis.labelWidth'),200,'responsive title width follows viewport theme');
  console.log('PASS hidden native timeline: independent extent/growth, anchored Ctrl+wheel, scale 0.05..100, pinned labels, vertical scroll, fit cut, unchanged project.');
  win.destroy();app.exit(0);
 }catch(error){console.error(error);win.destroy();app.exit(1)}
});




