import {test} from 'node:test';import assert from 'node:assert/strict';
import * as timeline from '../editor/core/timeline.mjs';
import {newProject,History} from '../editor/core/project.mjs';
test('left clip trim preserves end and clamps before the first frame and opposite handle',()=>{
 assert.equal(typeof timeline.resizeTimelineClip,'function');
 assert.deepEqual(timeline.resizeTimelineClip(20,30,10,'start',150),{start:30,duration:20});
 assert.deepEqual(timeline.resizeTimelineClip(20,30,-50,'start',150),{start:0,duration:50});
 assert.deepEqual(timeline.resizeTimelineClip(20,30,100,'start',150),{start:49,duration:1});
});
test('right clip trim and clip moves retain valid intervals',()=>{
 assert.equal(typeof timeline.resizeTimelineClip,'function');
 assert.deepEqual(timeline.resizeTimelineClip(20,30,200,'end',150),{start:20,duration:130});
 assert.deepEqual(timeline.resizeTimelineClip(20,30,-100,'end',150),{start:20,duration:1});
 assert.deepEqual(timeline.resizeTimelineClip(20,30,200,'move',150),{start:120,duration:30});
});
test('shortening a cut preserves cues without retiming retained camera keys and is undoable',()=>{
 assert.equal(typeof timeline.setCutDuration,'function');
 const p=newProject(),c=p.cuts[0];c.events=[{id:'inside',start:20,duration:60},{id:'outside',start:90,duration:2}];c.camera.keys.position=[{frame:100,value:[1,2,3]}];
 const h=new History(p);h.edit(p=>timeline.setCutDuration(p.cuts[0],50));
 assert.equal(h.value.cuts[0].duration,50);assert.deepEqual(h.value.cuts[0].events,c.events);
 assert.equal(h.value.cuts[0].camera.keys.position[0].frame,100);
 h.undo();assert.equal(h.value.cuts[0].events.length,2);h.redo();assert.equal(h.value.cuts[0].duration,50);
 assert.throws(()=>timeline.setCutDuration(c,0));
});
test('lengthening a shot keeps original actor ranges without changing speed',()=>{
 assert.equal(typeof timeline.setCutDuration,'function');
 const c={duration:150,events:[],actors:{a:{start:0,end:150,speed:1},b:{start:10,end:100,speed:.5}}};
 timeline.setCutDuration(c,300);assert.equal(c.actors.a.end,150);assert.equal(c.actors.b.end,100);assert.equal(c.actors.a.speed,1);
});
