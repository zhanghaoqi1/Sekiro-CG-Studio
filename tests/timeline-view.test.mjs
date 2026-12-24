import {test} from 'node:test';
import assert from 'node:assert/strict';
import {TimelineViewState, rulerTicks} from '../editor/core/timeline-view.mjs';

test('view starts with sixty seconds plus cut breathing room, independent of zoom',()=>{
 const view=new TimelineViewState({fps:60,duration:150});
 assert.equal(view.extent,3600);assert.equal(view.pixelsPerFrame,4);
 const extent=view.extent;view.setZoom(.05,{scroll:0,pointer:500,labelWidth:180});
 assert.equal(view.extent,extent);assert.equal(view.pixelsPerFrame,.2);
 view.setZoom(100,{scroll:0,pointer:500,labelWidth:180});assert.equal(view.extent,extent);
 view.sync({fps:60,duration:6000});assert.ok(view.extent>=6600);
});

test('zoom preserves the frame under the pointer in either direction',()=>{
 const view=new TimelineViewState({fps:60,duration:150});
 const anchor={scroll:2500,pointer:600,labelWidth:180};
 const before=view.frameAt(anchor.pointer,anchor.scroll,anchor.labelWidth);
 const scroll=view.setZoom(2.75,anchor);
 assert.ok(Math.abs(view.frameAt(anchor.pointer,scroll,anchor.labelWidth)-before)<1e-9);
 const back=view.setZoom(1,{...anchor,scroll});assert.ok(Math.abs(back-anchor.scroll)<1e-9);
});

test('right edge grows the independent canvas while fit and sync leave project untouched',()=>{
 const project=Object.freeze({fps:60,cuts:Object.freeze([Object.freeze({id:'cut',duration:150})])});
 const view=new TimelineViewState({fps:project.fps,duration:project.cuts[0].duration});
 assert.equal(view.growNearRight(0,900,180),false);
 const old=view.extent;assert.equal(view.growNearRight(view.width(180)-900,900,180),true);
 assert.ok(view.extent>old);const grown=view.extent;
 view.fitCut(1000,180);assert.ok(Math.abs(view.position(150,180)-960)<1e-9);
 view.sync({fps:project.fps,duration:project.cuts[0].duration});
 assert.equal(view.extent,grown);assert.equal(project.cuts[0].duration,150);
});

test('ruler ticks follow frame scale, cover the visible window and stay bounded at extreme zoom',()=>{
 for(const scale of [.2,4,400]){
  const ticks=rulerTicks({pixelsPerFrame:scale,start:100000,end:100000+1000/scale,fps:60});
  assert.ok(ticks.length>=2&&ticks.length<25);
  assert.ok(ticks.every(t=>Number.isInteger(t.frame)&&typeof t.label==='string'));
  assert.ok(ticks.at(-1).frame*scale-ticks[0].frame*scale>=400);
 }
});

