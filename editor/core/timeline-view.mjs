// Ephemeral timeline navigation. Never serialize this state into a project.
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const positive=(n,fallback)=>Number.isFinite(n)&&n>0?n:fallback;
export class TimelineViewState {
 constructor({fps=60,duration=1,zoom=1}={}){
  this.zoom=clamp(positive(zoom,1),.05,100);this.extent=0;
  this.sync({fps,duration});
 }
 get pixelsPerFrame(){return 4*this.zoom}
 sync({fps=this.fps,duration=this.duration}={}){
  this.fps=positive(fps,60);this.duration=positive(duration,1);
  this.extent=Math.max(this.extent,Math.ceil(this.fps*60),Math.ceil(this.duration+this.fps*10));
  return this;
 }
 position(frame,labelWidth=0){return labelWidth+frame*this.pixelsPerFrame}
 width(labelWidth=0){return this.position(this.extent,labelWidth)}
 frameAt(pointer,scroll=0,labelWidth=0){return (pointer+scroll-labelWidth)/this.pixelsPerFrame}
 setZoom(next,{scroll=0,pointer=0,labelWidth=0}={}){
  // At the pinned titles, anchor the first visible frame instead of a negative time.
  pointer=Math.max(pointer,labelWidth);
  const frame=this.frameAt(pointer,scroll,labelWidth);
  this.zoom=clamp(positive(next,this.zoom),.05,100);
  return Math.max(0,this.position(frame,labelWidth)-pointer);
 }
 fitCut(viewportWidth,labelWidth=0){
  this.zoom=clamp(Math.max(1,viewportWidth-labelWidth-40)/(4*this.duration),.05,100);
  return 0;
 }
 growNearRight(scroll,viewportWidth,labelWidth=0){
  const remaining=this.width(labelWidth)-scroll-viewportWidth;
  if(remaining>Math.min(300,viewportWidth*.5))return false;
  // Grow enough to leave a full viewport of breathing room even when zoomed far out.
  this.extent=Math.ceil(Math.max(this.extent+this.fps*60,(scroll+2*viewportWidth-labelWidth)/this.pixelsPerFrame));
  return true;
 }
}

export function rulerTicks({pixelsPerFrame,start=0,end,fps=60}){
 const raw=90/pixelsPerFrame,power=10**Math.floor(Math.log10(raw));
 const step=Math.max(1,[1,2,5,10].map(n=>n*power).find(n=>n>=raw));
 const result=[];
 for(let frame=Math.max(0,Math.ceil(start/step)*step);frame<=end;frame+=step){
  frame=Math.round(frame);const seconds=frame/fps;
  const minutes=Math.floor(seconds/60),sec=seconds-minutes*60;
  const label=step<fps?`${frame}f`:`${minutes}:${sec.toFixed(step<fps*10?1:0).padStart(step<fps*10?4:2,'0')}`;
  result.push({frame,label});
  if(result.length>=1000)break;
 }
 return result;
}
