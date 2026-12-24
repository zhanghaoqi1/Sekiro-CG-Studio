import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as layout from '../editor/core/layout.mjs';
import * as workspace from '../editor/workspace-layout.mjs';

test('layout fits a 1050px workspace without sacrificing the preview or readable sidebars',()=>{
 const s=layout.clampLayout({leftWidth:900,rightWidth:900,timelineHeight:900,curveHeight:900},{width:1034,height:590,transportHeight:75,curveMin:205,curveVisible:true});
 assert.ok(s.leftWidth>=164);assert.ok(s.rightWidth>=220);
 assert.ok(1034-s.leftWidth-s.rightWidth-14>=300);
 assert.ok(s.timelineHeight>=155);assert.ok(s.curveHeight>=205);
 assert.ok(590-s.timelineHeight-s.curveHeight>=180);
});
test('drag dimensions leave the other independent panels unchanged when space allows',()=>{
 const env={width:1800,height:1000,curveVisible:true,curveMin:200};
 const original=layout.clampLayout({},env);
 const next=layout.clampLayout({...original,curveHeight:original.curveHeight+40},env);
 assert.equal(next.timelineHeight,original.timelineHeight);assert.equal(next.leftWidth,original.leftWidth);
 const horizontal=layout.clampLayout({...next,leftWidth:next.leftWidth+35},env);
 assert.equal(horizontal.rightWidth,next.rightWidth);
});
test('restore ignores malformed storage, unknown properties and invalid dimensions',()=>{
 assert.deepEqual(layout.restoreLayout('{bad'),layout.DEFAULT_LAYOUT);
 assert.deepEqual(layout.restoreLayout('null'),layout.DEFAULT_LAYOUT);
 const state=layout.restoreLayout('{"leftWidth":250,"rightWidth":"500","curveHeight":-20,"project":{"name":"x"}}');
 assert.equal(state.leftWidth,250);assert.equal(state.rightWidth,layout.DEFAULT_LAYOUT.rightWidth);
 assert.equal(state.curveHeight,layout.DEFAULT_LAYOUT.curveHeight);assert.equal('project' in state,false);
 assert.deepEqual(layout.restoreLayout(layout.serializeLayout(state)),state);
});
test('shrinking the window clamps restored sizes and hidden curves do not steal timeline space',()=>{
 const s=layout.clampLayout({timelineHeight:700,curveHeight:500},{width:1034,height:590,transportHeight:75,curveMin:205,curveVisible:false});
 assert.equal(s.timelineHeight,410);assert.equal(s.curveHeight,500);
 const shown=layout.clampLayout(s,{width:1034,height:590,transportHeight:75,curveMin:205,curveVisible:true});
 assert.ok(shown.timelineHeight+shown.curveHeight<=410);assert.ok(shown.curveHeight>=205);
});

test('curve minimum includes both direct tool rows and bottom help without counting nested help twice',()=>{
 // DOM-shaped dimensions isolate browser measurement from layout bounds in Node.
 const child=(className,height,margin=0)=>({matches:selector=>selector==='.'+className,offsetHeight:height,margin});
 const first=child('curveTools',62,7),second=child('curveTools',34,7),help=child('curveHelp',32),graph=child('graph',150);
 const panel={children:[first,second,graph,help],ownerDocument:{defaultView:{getComputedStyle:el=>({marginTop:'0px',marginBottom:el.margin+'px'})}}};
 second.children=[child('curveHelp',999)];
 assert.equal(workspace.curvePanelMinimumHeight(panel),260);
 second.offsetHeight=68;
 assert.equal(workspace.curvePanelMinimumHeight(panel),294,'a wrapped second toolbar increases the usable minimum');
});
