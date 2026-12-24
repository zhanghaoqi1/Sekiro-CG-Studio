import {actorSpeedAt,resolveActorClip,validateActorRetiming} from './core/action-retiming.mjs';
import {CurveTimeRuler} from './curve-time-ruler.mjs';
import {rotationCurveKeys,commitRotationCurve,bakeRotationEuler,eulerFromQuaternionContinuous} from './core/rotation-curves.mjs';
import {curveMode,tangentMode,curveHandles,curveFitValues,setCurveInterpolation,setCurveTangents,editCurveHandle,setCurveSlope,recalculateAutoTangents} from './core/bezier.mjs';
import {clamp,curveBounds} from './core/evaluate.mjs';
import {editableCameraKeys,tidyCameraKeys,curveValue,zoomCurveRange,curveScrollModel,scrollCurveRange,sampleCurveValues,keysInCurveBox,offsetCurveKeys,smoothCurveKeys,translateCurveKeys,translateLinkedCurveKeys} from './core/curves.mjs';

// View and selection stay outside project data; edits use the application's History.
export class CurveEditor {
 constructor({getCut,getFrame,setFrame=null,edit,status,getActorId=()=>null,getProject=()=>null,getActorClipId=()=>null,root=document}){
  Object.assign(this,{getCut,getFrame,setFrame,edit,status,getActorId,getProject,getActorClipId,root});this.$=id=>root.getElementById(id);
  this.selection=new Set();this.active=null;this.state=null;this.drag=null;
  this.canvas=this.$('curveCanvas');this.canvas.tabIndex=0;
  const graph=this.$('curveGraph');if(getComputedStyle(graph).position==='static')graph.style.position='relative';
  this.playheadOverlay=this.canvas.ownerDocument.createElement('div');
  this.playheadOverlay.style.cssText='position:absolute;width:1px;background:#4772b3;pointer-events:none;z-index:1';
  graph.append(this.playheadOverlay);this.timeRuler=new CurveTimeRuler(this);
  this.scrollModels={};
  for(const axis of ['X','Y'])this.$('curveScroll'+axis).addEventListener('scroll',()=>{
   const model=this.scrollModels[axis],bar=this.$('curveScroll'+axis),offset=axis==='X'?bar.scrollLeft:bar.scrollTop;
   if(!model||Math.abs(offset-model.synced)<.5||this.drag)return;
   this.state[axis==='X'?'x':'y']=scrollCurveRange(model,offset);this.render();
  });
  for(const id of ['curveProperty','curveAxis'])this.$(id).onchange=()=>{this.reset();this.render()};
  if(this.$('curveActor'))this.$('curveActor').onchange=()=>{this.reset();this.render()};
  if(this.$('curveInsertKey'))this.$('curveInsertKey').onclick=()=>this.insertKey();
  this.$('curveFit').onclick=()=>{this.state=null;this.render()};
  for(const axis of ['X','Y'])this.$('curveZoom'+axis).onchange=e=>{
   this.ensure();const target=clamp(Number(e.target.value)||1,.1,100),key=axis==='X'?'x':'y',zoom='zoom'+axis;
   const bounds=this.state[key];this.state[key]=zoomCurveRange(bounds,target/this.state[zoom],(bounds[0]+bounds[1])/2);this.state[zoom]=target;this.render();
  };
  const tidy=this.canvas.ownerDocument.createElement('button');
  tidy.id='curveTidyCamera';tidy.textContent='整理镜外帧';
  tidy.title='仅整理本镜基础相机和焦点轨道，保留边界插值。延长镜头时无法恢复已整理的远端帧，可撤销。';
  this.$('curveClear').after(tidy);
  tidy.onclick=()=>{
   const cut=this.getCut(),{tracks,removed}=tidyCameraKeys(cut);
   if(!removed){this.status('没有可安全整理的镜外关键帧。');return}
   if(!this.canvas.ownerDocument.defaultView.confirm('整理本镜基础相机和焦点轨道的 '+removed+' 个镜外关键帧？保留当前运镜和边界插值。以后延长镜头将失去这些帧，可撤销。'))return;
   this.edit(project=>Object.assign(project.cuts.find(c=>c.id===cut.id).camera.keys,structuredClone(tracks)));
   this.status('已整理 '+removed+' 个镜外关键帧，保留边界插值，可撤销。');
  };
  this.$('curveSelectAll').onclick=()=>{this.ensure();this.selection=new Set(this.editable().map(k=>k.frame));this.active=[...this.selection][0]??null;this.render()};
  this.$('curveClear').onclick=()=>{this.selection.clear();this.active=null;this.render()};
  this.$('curveDelete').onclick=()=>this.remove();
  this.$('curveSmooth').onclick=()=>this.smooth();
  if(this.$('curveMoveFrames'))this.$('curveMoveFrames').onclick=()=>this.moveFrames(Number(this.$('curveFrameOffset')?.value));
  if(this.$('curveFrame'))this.$('curveFrame').onchange=e=>{if(this.active!==null)this.moveFrames(Number(e.target.value)-this.active)};
  this.$('curveValue').onchange=e=>{
   const value=Number(e.target.value),active=this.keys().find(k=>k.frame===this.active);
   if(active&&Number.isFinite(value))this.offset(value-curveValue(active,this.axis()));
  };
  if(this.$('curveInterpolation'))this.$('curveInterpolation').onchange=e=>this.commit(setCurveInterpolation(this.keys(),[...this.selection],this.axis(),e.target.value));
  if(this.$('curveTangent'))this.$('curveTangent').onchange=e=>this.commit(setCurveTangents(this.keys(),[...this.selection],this.axis(),e.target.value));
  for(const side of ['In','Out'])if(this.$('curveSlope'+side))this.$('curveSlope'+side).onchange=e=>{const slope=Number(e.target.value);if(e.target.value.trim()&&Number.isFinite(slope))this.commit(setCurveSlope(this.keys(),this.active,this.axis(),side.toLowerCase(),slope))};
  this.canvas.addEventListener('pointerdown',e=>this.down(e));
  this.canvas.addEventListener('pointermove',e=>this.move(e));
  this.canvas.addEventListener('pointerup',e=>this.up(e));
  this.canvas.addEventListener('pointercancel',()=>{this.drag=null;this.render()});
  this.canvas.addEventListener('contextmenu',e=>e.preventDefault());
  this.canvas.addEventListener('wheel',e=>this.wheel(e),{passive:false});
  this.canvas.addEventListener('keydown',e=>{
   if(e.key==='Escape'){this.drag=null;this.selection.clear();this.active=null;this.render()}
   if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();this.remove()}
   if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'){e.preventDefault();e.stopPropagation();this.$('curveSelectAll').click()}
  });
  this.resize=new ResizeObserver(()=>this.render());this.resize.observe(this.canvas);
 }
 property(){return this.$('curveProperty').value}
 axis(){return ['position','focus','rotation'].includes(this.property())?Number(this.$('curveAxis').value):0}
 actorId(){const id=this.$('curveActor')?.value;return this.getCut().actors?.[id]?id:this.getActorId?.()||Object.keys(this.getCut().actors||{})[0]}
 actorBinding(){const root=this.getCut().actors?.[this.actorId()],id=this.getActorClipId?.(this.actorId());if(id==='primary')return root;return id?[root,...(root?.clips||[])].find(c=>c?.id===id)||resolveActorClip(root,this.getFrame()):resolveActorClip(root,this.getFrame())}
 insertKey(){
  if(this.property()!=='actionSpeed')return false;
  const binding=this.actorBinding();if(!binding){this.status('请先选择有动作轨道的角色。');return false}
  const frame=Math.round(clamp(this.getFrame(),binding.start,binding.end)),next=this.keys().filter(k=>k.frame!==frame);
  next.push({frame,value:actorSpeedAt(binding,frame),mode:'linear'});next.sort((a,b)=>a.frame-b.frame);
  if(!this.commit(next))return false;this.selection=new Set([frame]);this.active=frame;this.render();return true;
 }
 editable(){return editableCameraKeys(this.getCut(),this.property(),this.keys())}
 keys(){if(this.property()==='actionSpeed')return this.actorBinding()?.speedKeys||[];if(this.property()==='rotation'){const c=this.getCut();return c.camera.keys.rotation?.length||c.camera.keys.rotationEuler?.length?rotationCurveKeys(c):[]}return this.property()==='pathProgress'?this.getCut().camera.path?.progress||[]:this.getCut().camera.keys[this.property()]||[]}
 reset(){this.state=null;this.selection.clear();this.active=null;this.drag=null}
 ensure(){
  const cut=this.getCut(),prop=this.property(),id=cut.id+':'+cut.duration+':'+prop+':'+this.axis()+(prop==='actionSpeed'?':'+this.actorId()+':'+this.actorBinding()?.start:'');
  if(this.state?.id!==id){
   if(this.state&&this.state.id!==id){this.selection.clear();this.active=null;this.drag=null}
   const homeY=curveBounds(curveFitValues(this.keys(),this.axis()));
   this.state={id,x:[0,cut.duration],y:[...homeY],homeX:[0,cut.duration],homeY,zoomX:1,zoomY:1};
  }
  this.state.homeY=curveBounds(curveFitValues(this.keys(),this.axis()));
  const frames=new Set(this.editable().map(k=>k.frame));this.selection=new Set([...this.selection].filter(f=>frames.has(f)));
  if(!this.selection.has(this.active))this.active=[...this.selection][0]??null;
 }
 geometry(){
  const w=this.canvas.clientWidth||800,h=this.canvas.clientHeight||240,l=78,r=w-12,t=12,b=h-28,{x,y}=this.state;
  return {w,h,l,r,t,b,x:f=>l+(f-x[0])/(x[1]-x[0])*(r-l),y:v=>b-(v-y[0])/(y[1]-y[0])*(b-t),frame:px=>x[0]+(px-l)/(r-l)*(x[1]-x[0]),value:py=>y[0]+(b-py)/(b-t)*(y[1]-y[0])};
 }
 handles(keys=this.keys()){return this.active===null?[]:curveHandles(keys,this.active,this.axis())}
 point(e){const rect=this.canvas.getBoundingClientRect();return {x:e.clientX-rect.left,y:e.clientY-rect.top}}
 render(){
  if(this.$('curvePanel').hidden)return;this.syncActors();this.ensure();
  const hint=this.$('curveDriverHint');if(hint)hint.textContent=this.property()==='actionSpeed'?'纵轴：动作速度倍率；1 = 正常，0 = 停顿。横轴：分镜帧。贝塞尔负值部分按 0 处理。':this.property()==='position'&&this.getCut().camera.path?.enabled?'机位由路径驱动；这里保留原曲线，请编辑路径进度。':this.property()==='pathProgress'?'0 = 路线起点，1 = 终点；可设停顿、倒退和贝塞尔缓动。':this.property()==='rotation'?'单位：度；X 俯仰 / Y 偏航 / Z 滚转（YXZ）。首次编辑按整数帧保留原朝向。':'';
  const g=this.geometry(),{w,h,l,r,t,b}=g,ctx=this.canvas.getContext('2d'),dpr=window.devicePixelRatio||1;
  this.canvas.width=Math.round(w*dpr);this.canvas.height=Math.round(h*dpr);ctx.scale(dpr,dpr);
  const {x:xb,y:yb}=this.state,axis=this.axis(),keys=this.keys();
  this.canvas.setAttribute('aria-label',`曲线：帧 ${xb[0].toFixed(3)} 至 ${xb[1].toFixed(3)}，数值 ${yb[0].toFixed(4)} 至 ${yb[1].toFixed(4)}`);
  for(const option of this.$('curveAxis').options)option.textContent=this.property()==='rotation'?['X · 俯仰','Y · 偏航','Z · 滚转'][Number(option.value)]:['X','Y','Z'][Number(option.value)];
  this.$('curveAxis').disabled=!['position','focus','rotation'].includes(this.property());
  ctx.font='11px Consolas';
  const label=(v,span)=>Math.abs(v)>=1e6||span<.0001?v.toExponential(2):Number(v.toFixed(span<1?5:2)).toString();
  for(let i=0;i<=4;i++){
   const v=yb[0]+(yb[1]-yb[0])*i/4,py=g.y(v);ctx.strokeStyle='#252525';ctx.beginPath();ctx.moveTo(l,py);ctx.lineTo(r,py);ctx.stroke();ctx.fillStyle='#b8b8b8';ctx.fillText(label(v,yb[1]-yb[0]),2,py+4);
  }
  for(let i=0;i<=8;i++){
   const f=xb[0]+(xb[1]-xb[0])*i/8,px=g.x(f);ctx.strokeStyle='#252525';ctx.beginPath();ctx.moveTo(px,t);ctx.lineTo(px,b);ctx.stroke();ctx.fillStyle='#b8b8b8';ctx.fillText(label(f,xb[1]-xb[0]),Math.min(r-28,px),h-7);
  }
  ctx.save();ctx.beginPath();ctx.rect(l,t,r-l,b-t);ctx.clip();
  const preview=this.drag?.next||keys,previewSelection=this.drag?.kind==='keys'&&this.drag.result?new Set(this.drag.result.frames):this.selection,previewActive=this.active===null?null:this.active+(this.drag?.result?.frameDelta||0);
  const base=this.property()==='actionSpeed'?(this.actorBinding()?.speed??1):this.property()==='rotation'?eulerFromQuaternionContinuous(this.getCut().camera.rotation):this.getCut().camera[this.property()]??0,fallback=Array.isArray(base)?base[axis]:base;
  const frames=Array.from({length:Math.ceil(r-l)+1},(_,i)=>xb[0]+i/Math.ceil(r-l)*(xb[1]-xb[0]));
  const values=sampleCurveValues(preview,frames,axis,fallback).map(value=>this.property()==='actionSpeed'?Math.max(0,value):value);
  ctx.strokeStyle='#ffaf23';ctx.beginPath();
  for(let i=0;i<=Math.ceil(r-l);i++){
   if(i===0)ctx.moveTo(g.x(frames[i]),g.y(values[i]));else ctx.lineTo(g.x(frames[i]),g.y(values[i]));
  }ctx.stroke();
  for(const k of preview){ctx.fillStyle=previewSelection.has(k.frame)?'#ffffff':'#ff8500';ctx.fillRect(g.x(k.frame)-3,g.y(curveValue(k,axis))-3,6,6)}
  const activeKey=preview.find(k=>k.frame===previewActive);
  if(activeKey)for(const handle of curveHandles(preview,previewActive,axis)){
   const px=g.x(handle.frame),py=g.y(handle.value);ctx.strokeStyle=handle.side==='in'?'#74c8ff':'#84e3b0';ctx.fillStyle=ctx.strokeStyle;
   ctx.beginPath();ctx.moveTo(g.x(activeKey.frame),g.y(curveValue(activeKey,axis)));ctx.lineTo(px,py);ctx.stroke();ctx.beginPath();ctx.arc(px,py,5,0,Math.PI*2);ctx.fill();
  }
  if(this.drag?.kind==='box'){
   const {start,end}=this.drag;ctx.fillStyle='#70a5e32b';ctx.strokeStyle='#a8c9f4';ctx.fillRect(start.x,start.y,end.x-start.x,end.y-start.y);ctx.strokeRect(start.x,start.y,end.x-start.x,end.y-start.y);
  }ctx.restore();
  this.$('curveSelected').textContent=`已选 ${this.selection.size} 个`;
  for(const id of ['curveDelete','curveSmooth','curveClear'])this.$(id).disabled=!this.selection.size;
  const active=preview.find(k=>k.frame===previewActive),input=this.$('curveValue');input.disabled=!active;
  if(active&&document.activeElement!==input)input.value=Number(curveValue(active,axis).toFixed(6));
  const frameInput=this.$('curveFrame');if(frameInput){frameInput.disabled=!active;if(active&&document.activeElement!==frameInput)frameInput.value=active.frame}
  if(this.$('curveMoveFrames'))this.$('curveMoveFrames').disabled=!this.selection.size;
  for(const [id,read] of [['curveInterpolation',k=>curveMode(k,axis)],['curveTangent',k=>tangentMode(k,axis)]]){
   const el=this.$(id);if(el){el.disabled=!active;if(active&&document.activeElement!==el){const modes=[...previewSelection].map(frame=>preview.find(k=>k.frame===frame)).filter(Boolean).map(read);el.value=modes.every(v=>v===modes[0])?modes[0]:''}}
  }
  for(const side of ['In','Out']){const el=this.$('curveSlope'+side),handle=curveHandles(preview,previewActive,axis).find(h=>h.side===side.toLowerCase());if(el){el.disabled=!handle;if(document.activeElement!==el)el.value=active&&handle&&handle.frame!==active.frame?Number(((handle.value-curveValue(active,axis))/(handle.frame-active.frame)).toFixed(6)):''}}
  for(const axisName of ['X','Y'])this.$('curveZoom'+axisName).value=Number(this.state['zoom'+axisName].toFixed(3));
  this.syncScrollbars();
  this.updatePlayhead();
 }
 updatePlayhead(){
  if(!this.state||this.$('curvePanel').hidden)return;
  const g=this.geometry(),x=g.x(this.getFrame()),line=this.playheadOverlay;
  line.hidden=x<g.l||x>g.r;line.style.left=x+'px';line.style.top=g.t+'px';line.style.height=(g.b-g.t)+'px';line.dataset.x=String(x);
  this.timeRuler.render();
 }
 syncActors(){
  const el=this.$('curveActor');if(!el)return;const speed=this.property()==='actionSpeed';el.hidden=!speed;
  const insert=this.$('curveInsertKey');if(insert){insert.hidden=!speed;insert.disabled=!this.actorBinding()}
  this.$('curveTidyCamera').hidden=speed;
  const linked=this.$('curveLinkProperties');if(linked)linked.disabled=speed;
  if(!speed)return;const actors=this.getProject?.()?.actors||Object.keys(this.getCut().actors||{}).map(id=>({id,label:id})),selected=this.actorId();
  const signature=JSON.stringify(actors.filter(a=>this.getCut().actors[a.id]).map(a=>[a.id,a.label||a.resourceName||a.id]));
  if(el.dataset.actors!==signature){el.replaceChildren(...JSON.parse(signature).map(([id,label])=>{const option=document.createElement('option');option.value=id;option.textContent=label;return option}));el.dataset.actors=signature}
  el.value=selected||'';
 }
 syncScrollbars(){
  for(const axis of ['X','Y']){
   const bar=this.$('curveScroll'+axis),horizontal=axis==='X',pixels=horizontal?bar.clientWidth:bar.clientHeight;
   const model=curveScrollModel(this.state[horizontal?'x':'y'],this.state['home'+axis],pixels,!horizontal);
   bar.style.visibility=model.visible?'visible':'hidden';bar.setAttribute('aria-hidden',String(!model.visible));
   bar.firstElementChild.style[horizontal?'width':'height']=Math.ceil(model.content)+'px';
   if(horizontal)bar.scrollLeft=model.offset;else bar.scrollTop=model.offset;
   model.synced=horizontal?bar.scrollLeft:bar.scrollTop;this.scrollModels[axis]=model;
  }
 }
 down(e){
  if(![0,1,2].includes(e.button))return;this.ensure();const g=this.geometry(),point=this.point(e);
  e.preventDefault();this.canvas.focus();this.canvas.setPointerCapture(e.pointerId);
  if(e.button!==0){this.drag={kind:'pan',start:point,before:structuredClone(this.state)};return}
  if(point.x<g.l||point.x>g.r||point.y<g.t||point.y>g.b)return;
  const handle=this.handles().find(h=>Math.hypot(g.x(h.frame)-point.x,g.y(h.value)-point.y)<9);
  if(handle){this.drag={kind:'handle',side:handle.side,start:point,next:structuredClone(this.keys())};this.render();return}
  let hit=null,distance=10;
  for(const k of this.editable()){const d=Math.hypot(g.x(k.frame)-point.x,g.y(curveValue(k,this.axis()))-point.y);if(d<distance){hit=k;distance=d}}
  if(hit){
   if(e.shiftKey){if(this.selection.has(hit.frame))this.selection.delete(hit.frame);else this.selection.add(hit.frame);this.active=hit.frame;this.render();return}
   if(!this.selection.has(hit.frame))this.selection=new Set([hit.frame]);this.active=hit.frame;
   this.drag={kind:'keys',start:point,frameDelta:0,valueDelta:0,range:this.state.y[1]-this.state.y[0],source:structuredClone(this.keys()),frames:[...this.selection]};
  }else this.drag={kind:'box',start:point,end:point,base:e.shiftKey?new Set(this.selection):new Set()};
  this.render();
 }
 move(e){
  if(!this.drag)return;const point=this.point(e),g=this.geometry(),d=this.drag;
  if(d.kind==='pan'){
   const dx=(point.x-d.start.x)/(g.r-g.l)*(d.before.x[1]-d.before.x[0]),dy=(point.y-d.start.y)/(g.b-g.t)*(d.before.y[1]-d.before.y[0]);
   this.state.x=d.before.x.map(v=>v-dx);this.state.y=d.before.y.map(v=>v+dy);
  }else if(d.kind==='handle'){d.next=editCurveHandle(this.keys(),this.active,this.axis(),d.side,g.frame(point.x),g.value(point.y))}
  else if(d.kind==='keys'){
   d.frameDelta=Math.round((g.frame(point.x)-g.frame(d.start.x))*(e.shiftKey?.1:1));
   d.valueDelta=-(point.y-d.start.y)/(g.b-g.t)*d.range*(e.shiftKey?.1:1);
   try{d.result=this.translation(d.frameDelta,d.valueDelta,d.source,d.frames);d.next=d.result.keys;d.error=null}
   catch(error){d.result=null;d.next=d.source;d.error=error.message}
  }
  else{
   d.end=point;this.selection=new Set([...d.base,...keysInCurveBox(this.editable(),this.axis(),{frames:[g.frame(d.start.x),g.frame(point.x)],values:[g.value(d.start.y),g.value(point.y)]})]);this.active=[...this.selection][0]??null;
  }this.render();
 }
 up(e){
  if(!this.drag)return;this.move(e);const d=this.drag;this.drag=null;
  if(this.canvas.hasPointerCapture(e.pointerId))this.canvas.releasePointerCapture(e.pointerId);
  if(d.kind==='handle'){this.commit(d.next);this.render();return}
  if(d.kind==='keys'){
   if(d.error)this.status(d.error);else if(d.result)this.commitTranslation(d.result);
   this.render();
  }else this.render();
 }
 wheel(e){
  if(this.drag)return;this.ensure();
  const point=this.point(e),g=this.geometry(),delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?g.h:1);
  if(!e.ctrlKey&&!e.altKey){
   const axis=e.shiftKey?'X':'Y',model=this.scrollModels[axis];
   if(!model?.visible)return;
   e.preventDefault();e.stopPropagation();this.state[axis==='X'?'x':'y']=scrollCurveRange(model,model.synced+delta);this.render();return;
  }
  e.preventDefault();e.stopPropagation();if(e.ctrlKey&&e.altKey)return;
  const axis=e.ctrlKey?'X':'Y',name=axis==='X'?'x':'y',old=this.state['zoom'+axis],factor=Math.exp(-clamp(delta,-600,600)*.002),next=clamp(old*factor,.1,100);
  const anchor=axis==='X'?g.frame(clamp(point.x,g.l,g.r)):g.value(clamp(point.y,g.t,g.b));
  this.state[name]=zoomCurveRange(this.state[name],next/old,anchor);this.state['zoom'+axis]=next;this.render();
 }
 commit(next,message){
  if(this.property()==='actionSpeed'){
   const original=this.actorBinding();if(!original){this.status('请先选择有动作轨道的角色。');return false}
   next=recalculateAutoTangents(next.map(k=>({...k,value:Math.max(0,k.value)})),0);
   try{validateActorRetiming({...original,speedKeys:next},this.getCut().duration)}catch(error){this.status(error.message);return false}
   if(JSON.stringify(next)===JSON.stringify(this.keys()))return false;
   const cutId=this.getCut().id,actorId=this.actorId(),primary=this.getCut().actors[actorId],index=primary===original?-1:primary.clips.indexOf(original);
   this.edit(project=>{const binding=project.cuts.find(c=>c.id===cutId).actors[actorId];(index<0?binding:binding.clips[index]).speedKeys=next});if(message)this.status(message);return true;
  }
  if(this.property()==='position'&&this.getCut().camera.path?.enabled){this.status('机位由三维路径驱动，请编辑路径或进度，或先停用 / 烘焙路径。');return}
  if(this.property()==='pathProgress'&&!this.getCut().camera.path){this.status('请先在“路径运镜”中创建路线。');return}
  if(this.property()==='pathProgress'&&!next.length){this.status('路径至少保留一个进度关键帧。');return}
  if(this.property()==='pathProgress')next=next.map(k=>({...k,value:clamp(k.value,0,1)}));
  next=recalculateAutoTangents(next,this.axis());
  if(JSON.stringify(next)===JSON.stringify(this.keys())){if(message)this.status('所选点没有可平滑的内部点，或数值已平滑；可扩大选择范围。');return}
  const property=this.property(),cutId=this.getCut().id;
  this.edit(project=>{const cam=project.cuts.find(c=>c.id===cutId).camera;if(property==='rotation'){if(next.length)commitRotationCurve(project.cuts.find(c=>c.id===cutId),next);else{delete cam.keys.rotationEuler;cam.keys.rotation=[]}}else if(property==='pathProgress')cam.path.progress=next;else cam.keys[property]=next});if(message)this.status(message);return true;
 }
 commitTranslation(result){
  const active=this.active;
  if(result.tracks){
   if(this.property()==='position'&&this.getCut().camera.path?.enabled){this.status('机位由三维路径驱动，请编辑路径或进度，或先停用 / 烘焙路径。');return false}
   if(this.property()==='pathProgress'&&!this.getCut().camera.path){this.status('请先在“路径运镜”中创建路线。');return false}
   if(!result.changed)return false;
   const cutId=this.getCut().id;
   this.edit(project=>{const cam=project.cuts.find(c=>c.id===cutId).camera;for(const [name,keys] of Object.entries(result.tracks)){if(name==='pathProgress')cam.path.progress=keys;else cam.keys[name]=keys}});
  }else if(!this.commit(result.keys))return false;
  this.selection=new Set(result.frames);this.active=active===null?null:active+result.frameDelta;return true;
 }
 translation(frameDelta,valueDelta=0,source=this.keys(),frames=[...this.selection]){
  const options={frameDelta,valueDelta,axis:this.axis(),property:this.property(),duration:this.getCut().duration};
  if(this.property()!=='actionSpeed'&&frames.length){
   const cam=this.getCut().camera;
   const range=['focus','blur'].includes(this.property())?cam.baseFocusRange:cam.baseCameraRange;
   if(range&&Number.isSafeInteger(frameDelta)){
    const start=Math.max(0,Math.ceil(range.start)),end=Math.min(options.duration,Math.floor(range.end));
    let first=Infinity,last=-Infinity;
    for(const f of frames){first=Math.min(first,f);last=Math.max(last,f)}
    if(first>=start&&last<=end)options.frameDelta=clamp(frameDelta,start-first,end-last);
   }
  }
  return this.property()!=='actionSpeed'&&this.$('curveLinkProperties')?.checked?translateLinkedCurveKeys(this.getCut().camera,this.property(),source,frames,options):translateCurveKeys(source,frames,options);
 }
 moveFrames(delta){
  if(!this.selection.size){this.status('请先选择需要移动的关键帧。');return false}
  try{
   const result=this.translation(delta);
   const moved=this.commitTranslation(result);this.render();return moved;
  }catch(error){this.status(error.message);this.render();return false}
 }
 offset(delta){this.commit(offsetCurveKeys(this.keys(),[...this.selection],this.axis(),delta,this.property()))}
 remove(){if(this.selection.size)this.commit(this.keys().filter(k=>!this.selection.has(k.frame)))}
 smooth(){
  if(!this.selection.size)return;
  const strength=clamp(Number(this.$('curveStrength').value)||0,0,100)/100,iterations=clamp(Math.round(Number(this.$('curvePasses').value)||1),1,20);
  this.$('curveStrength').value=strength*100;this.$('curvePasses').value=iterations;
  this.commit(smoothCurveKeys(this.keys(),[...this.selection],this.axis(),{strength,iterations,property:this.property()}),'已平滑所选曲线；时间和每段选区两端保持不变。');
 }
}
