import {TimelineViewState,rulerTicks} from './core/timeline-view.mjs';

/** Shared frame axis for ruler, clips, keys, playhead, range and pointer gestures.
 * position() includes pinned titles; lane geometry uses frame*pixelsPerFrame.
 * onChange renders application geometry on user view changes; sync never calls it.
 */
export function createTimelineView({scroll,timeline,ruler,zoomInput,onChange=()=>{},fitButton}={}){
 const document=timeline.ownerDocument,window=document.defaultView;
 const state=new TimelineViewState();
 const afterCut=document.createElement('div');afterCut.className='timelineAfterCut';afterCut.setAttribute('aria-hidden','true');
 const cutEnd=document.createElement('div');cutEnd.className='timelineCutEnd';cutEnd.setAttribute('aria-hidden','true');
 const cutLabel=document.createElement('span');cutEnd.append(cutLabel);timeline.append(afterCut,cutEnd);
 let ownedFit=false,rendering=false;
 if(!fitButton&&zoomInput){fitButton=document.createElement('button');fitButton.id='fitTimeline';fitButton.textContent='适配分镜';fitButton.title='只调整时间轴视图，不更改分镜帧数';zoomInput.closest('label')?.before(fitButton);ownedFit=true}
 if(zoomInput){zoomInput.min='.05';zoomInput.max='100';zoomInput.step='.01';zoomInput.value='1';zoomInput.title='Ctrl + 滚轮：以鼠标位置缩放；普通滚轮滚动轨道；Shift + 滚轮横向滚动'}
 function labelWidth(){return timeline.querySelector('.ruler > .trackTitle')?.offsetWidth||ruler.offsetLeft||180}
 function render(){
  if(rendering)return;rendering=true;
  try{
   const title=labelWidth(),ppf=state.pixelsPerFrame;
   timeline.style.width=`${state.width(title)}px`;
   timeline.style.setProperty('--timeline-tick-size',`${ppf*Math.max(1,Math.ceil(15/ppf))}px`);
   const start=Math.max(0,scroll.scrollLeft/ppf),end=Math.min(state.extent,(scroll.scrollLeft+scroll.clientWidth-title)/ppf);
   ruler.replaceChildren(...rulerTicks({pixelsPerFrame:ppf,start,end,fps:state.fps}).map(t=>{
    const span=document.createElement('span');span.className='timelineTick';span.style.left=`${t.frame*ppf}px`;span.textContent=t.label;return span;
   }));
   const x=state.position(state.duration,title);
   afterCut.style.left=`${x}px`;afterCut.style.width=`${Math.max(0,(state.extent-state.duration)*ppf)}px`;
   cutEnd.style.left=`${x}px`;cutLabel.textContent=`分镜结束 · ${state.duration}f`;
   if(zoomInput){zoomInput.value=String(state.zoom);zoomInput.setAttribute('aria-valuetext',`${state.zoom.toFixed(2)} 倍，${ppf.toFixed(2)} 像素/帧`)}
  }finally{rendering=false}
 }
 function changed(){render();onChange(api)}
 function setZoom(next,pointer=scroll.clientWidth/2){
  const top=scroll.scrollTop,nextScroll=state.setZoom(Number(next),{scroll:scroll.scrollLeft,pointer,labelWidth:labelWidth()});
  // Expand only if needed to contain the anchored viewport. Zoom alone does not reset extent.
  state.growNearRight(nextScroll,scroll.clientWidth,labelWidth());
  render();scroll.scrollLeft=nextScroll;scroll.scrollTop=top;changed();
 }
 function fitCut(){const top=scroll.scrollTop;state.fitCut(scroll.clientWidth,labelWidth());render();scroll.scrollLeft=0;scroll.scrollTop=top;changed()}
 function onScroll(){if(rendering)return;const grew=state.growNearRight(scroll.scrollLeft,scroll.clientWidth,labelWidth());render();if(grew)onChange(api)}
 function wheel(event){
  if(event.ctrlKey){event.preventDefault();setZoom(state.zoom*Math.exp(-event.deltaY*.002),event.clientX-scroll.getBoundingClientRect().left)}
  else if(event.shiftKey&&Math.abs(event.deltaY)>Math.abs(event.deltaX)){event.preventDefault();scroll.scrollLeft+=event.deltaY}
 }
 const input=event=>setZoom(event.target.value),fit=()=>fitCut();
 scroll.addEventListener('scroll',onScroll);scroll.addEventListener('wheel',wheel,{passive:false});
 zoomInput?.addEventListener('input',input);fitButton?.addEventListener('click',fit);
 const observer=window.ResizeObserver?new window.ResizeObserver(()=>{state.growNearRight(scroll.scrollLeft,scroll.clientWidth,labelWidth());changed()}):null;
 const api={
  get extent(){return state.extent},get pixelsPerFrame(){return state.pixelsPerFrame},get labelWidth(){return labelWidth()},
  get width(){return state.width(labelWidth())},get zoom(){return state.zoom},
  position:frame=>state.position(frame,labelWidth()),
  frameAt:clientX=>state.frameAt(clientX-scroll.getBoundingClientRect().left,scroll.scrollLeft,labelWidth()),
  setZoom,fitCut,render,
  sync(project,cut){state.sync({fps:project.fps,duration:cut.duration});
   const include=end=>{if(Number.isFinite(end))state.extent=Math.max(state.extent,Math.ceil(end+project.fps*5))};
   for(const b of Object.values(cut.actors||{})){include(b.end);for(const clip of b.clips||[])include(clip.end)}
   for(const clip of [...(cut.camera?.clips||[]),...(cut.camera?.focusClips||[]),cut.camera?.baseCameraRange,cut.camera?.baseFocusRange])include(clip?.end);
   for(const e of cut.events||[])include(e.start+e.duration);
   render();return api},
  destroy(){observer?.disconnect();scroll.removeEventListener('scroll',onScroll);scroll.removeEventListener('wheel',wheel);zoomInput?.removeEventListener('input',input);fitButton?.removeEventListener('click',fit);afterCut.remove();cutEnd.remove();if(ownedFit)fitButton?.remove()}
 };
 observer?.observe(scroll);render();return api;
}

