import {clamp} from './core/evaluate.mjs';

// Navigation has its own surface: it never shares curve key/handle drag state.
export class CurveTimeRuler {
 constructor(editor){
  this.editor=editor;
  const doc=editor.canvas.ownerDocument;
  this.element=doc.createElement('div');this.element.id='curveTimeRuler';
  this.element.style.cssText='position:relative;flex:0 0 46px;height:46px;min-height:46px;max-width:100%;background:#161c24;border-top:1px solid #364351;box-sizing:border-box';
  this.canvas=doc.createElement('canvas');this.canvas.id='curveTimeRulerCanvas';this.canvas.tabIndex=0;
  this.canvas.style.cssText='display:block;height:44px;width:100%;touch-action:none;cursor:ew-resize;outline-offset:-2px';
  this.canvas.setAttribute('role','slider');this.canvas.setAttribute('aria-label','曲线时间轴：拖动定位当前分镜帧');
  this.canvas.setAttribute('aria-valuemin','0');
  this.readout=doc.createElement('span');this.readout.style.cssText='position:absolute;left:4px;top:4px;font:10px/17px Consolas,monospace;color:#b9c9dd;white-space:pre;pointer-events:none';
  this.element.append(this.canvas,this.readout);editor.$('curveGraph').after(this.element);
  this.canvas.addEventListener('pointerdown',event=>{
   if(event.button!==0||!editor.setFrame)return;
   const g=editor.geometry(),x=event.clientX-this.canvas.getBoundingClientRect().left;
   if(x<g.l||x>g.r)return;
   event.preventDefault();event.stopPropagation();this.canvas.focus();
   this.pointer=event.pointerId;this.cutId=editor.getCut().id;
   this.canvas.setPointerCapture(event.pointerId);this.seek(event);
  });
  this.canvas.addEventListener('pointermove',event=>{if(this.pointer===event.pointerId){event.preventDefault();this.seek(event)}});
  this.canvas.addEventListener('pointerup',event=>{if(this.pointer===event.pointerId){this.seek(event);this.cancel()}});
  this.canvas.addEventListener('pointercancel',()=>this.cancel());
  this.canvas.addEventListener('lostpointercapture',()=>{this.pointer=null});
  this.canvas.addEventListener('keydown',event=>{
   if(!editor.setFrame)return;
   const frame=editor.getFrame(),duration=editor.getCut().duration;
   const next={ArrowLeft:frame-(event.shiftKey?10:1),ArrowRight:frame+(event.shiftKey?10:1),Home:0,End:duration}[event.key];
   if(next!==undefined){event.preventDefault();event.stopPropagation();this.setFrame(next)}
   if(event.key==='Escape')this.cancel();
  });
 }
 cancel(){const pointer=this.pointer;this.pointer=null;if(pointer!=null&&this.canvas.hasPointerCapture(pointer))this.canvas.releasePointerCapture(pointer)}
 setFrame(frame){this.editor.setFrame(Math.round(clamp(frame,0,this.editor.getCut().duration)));this.editor.updatePlayhead()}
 seek(event){
  if(this.cutId!==this.editor.getCut().id){this.cancel();return}
  const x=event.clientX-this.canvas.getBoundingClientRect().left;
  this.setFrame(this.editor.geometry().frame(x));
 }
 render(){
  const e=this.editor,g=e.geometry(),{w,l,r}=g,cut=e.getCut();
  if(this.pointer!=null&&cut.id!==this.cutId)this.cancel();
  this.element.style.width=w+'px';
  const canvas=this.canvas,ctx=canvas.getContext('2d'),dpr=window.devicePixelRatio||1;
  canvas.width=Math.round(w*dpr);canvas.height=Math.round(44*dpr);ctx.scale(dpr,dpr);
  const [start,end]=e.state.x,frame=e.getFrame(),fps=Number(e.getProject?.()?.fps)||30;
  canvas.dataset.start=String(start);canvas.dataset.end=String(end);
  canvas.setAttribute('aria-valuemax',String(cut.duration));canvas.setAttribute('aria-valuenow',String(frame));
  canvas.setAttribute('aria-valuetext',`${frame} 帧，${(frame/fps).toFixed(3)} 秒`);
  this.readout.textContent=`帧 ${Number(frame.toFixed(2))}\n${(frame/fps).toFixed(3)} 秒`;
  ctx.save();ctx.beginPath();ctx.rect(l,0,r-l,44);ctx.clip();
  const target=(end-start)/Math.max(1,(r-l)/90),power=10**Math.floor(Math.log10(Math.max(1,target)));
  const step=[1,2,5,10].map(v=>v*power).find(v=>v>=target)||power*10;
  const minor=Math.max(1,Math.round(step/5));
  ctx.font='10px Consolas,monospace';ctx.textAlign='center';
  for(let f=Math.ceil(start/minor)*minor;f<=end;f+=minor){const x=g.x(f);ctx.strokeStyle='#344352';ctx.beginPath();ctx.moveTo(x,36);ctx.lineTo(x,43);ctx.stroke()}
  for(let f=Math.ceil(start/step)*step;f<=end;f+=step){
   const x=g.x(f);ctx.strokeStyle='#6a7e92';ctx.beginPath();ctx.moveTo(x,34);ctx.lineTo(x,44);ctx.stroke();
   ctx.fillStyle='#c6d4e4';ctx.fillText(`${f}f`,x,13);ctx.fillStyle='#8196ac';ctx.fillText(`${Number((f/fps).toFixed(3))}s`,x,28);
  }
  const x=g.x(frame);ctx.fillStyle='#73b6ff';ctx.beginPath();ctx.moveTo(x-5,0);ctx.lineTo(x+5,0);ctx.lineTo(x,7);ctx.fill();
  ctx.strokeStyle='#73b6ff';ctx.beginPath();ctx.moveTo(x,7);ctx.lineTo(x,44);ctx.stroke();ctx.restore();
 }
}
