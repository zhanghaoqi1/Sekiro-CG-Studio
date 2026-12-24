import {marqueeRect,marqueeSelection} from './core/timeline-marquee.mjs';
import {timelineSelectionKey} from './core/timeline-selection.mjs';

/** Blank-lane only. All geometry is content-local, so pinned headers and scroll
 * offsets do not become clips. Uses frame extents rather than CSS min-width. */
export function createTimelineMarquee({scroll,tracks,getPixelsPerFrame,getLabelWidth,getSelection,setSelection}){
 const document=tracks.ownerDocument,window=document.defaultView;
 const overlay=document.createElement('div');overlay.className='timelineMarquee';overlay.hidden=true;overlay.setAttribute('aria-hidden','true');document.body.append(overlay);
 let gesture=null;
 const viewport=()=>{const r=scroll.getBoundingClientRect();return {left:r.left+scroll.clientLeft+getLabelWidth(),right:r.left+scroll.clientLeft+scroll.clientWidth,top:Math.max(r.top+scroll.clientTop,scroll.querySelector('.ruler')?.getBoundingClientRect().bottom||r.top),bottom:r.top+scroll.clientTop+scroll.clientHeight}};
 const point=e=>{const v=viewport();return {x:scroll.scrollLeft+Math.max(0,Math.min(v.right-v.left,e.clientX-v.left)),y:scroll.scrollTop+Math.max(0,Math.min(v.bottom-v.top,e.clientY-v.top))}};
 function candidates(){const v=viewport(),ppf=getPixelsPerFrame();return [...tracks.querySelectorAll('.clip[data-timeline-selection]')].map(clip=>{const r=clip.getBoundingClientRect();return {selection:JSON.parse(clip.dataset.timelineSelection),left:Number(clip.dataset.timelineStart)*ppf,right:(Number(clip.dataset.timelineStart)+Number(clip.dataset.timelineDuration))*ppf,top:r.top-v.top+scroll.scrollTop,bottom:r.bottom-v.top+scroll.scrollTop}})}
 function paint(selection){const keys=new Set(selection.map(timelineSelectionKey));for(const clip of tracks.querySelectorAll('.clip[data-timeline-selection]'))clip.classList.toggle('selected',keys.has(timelineSelectionKey(JSON.parse(clip.dataset.timelineSelection))))}
 function preview(){if(!gesture)return;const g=gesture,end=point(g.last),r=marqueeRect(g.start,end),v=viewport();if(!g.moved){overlay.hidden=true;return}
  const left=Math.max(v.left,v.left+r.left-scroll.scrollLeft),right=Math.min(v.right,v.left+r.right-scroll.scrollLeft),top=Math.max(v.top,v.top+r.top-scroll.scrollTop),bottom=Math.min(v.bottom,v.top+r.bottom-scroll.scrollTop);
  overlay.hidden=right<=left||bottom<=top;Object.assign(overlay.style,{left:left+'px',top:top+'px',width:Math.max(0,right-left)+'px',height:Math.max(0,bottom-top)+'px'});
  g.next=marqueeSelection(g.before,candidates(),r,g.modifiers);paint(g.next);
 }
 function move(e){if(!gesture||e.pointerId!==gesture.id)return;gesture.last={clientX:e.clientX,clientY:e.clientY};if(Math.hypot(e.clientX-gesture.origin.clientX,e.clientY-gesture.origin.clientY)>=3)gesture.moved=true;preview()}
 function finish(cancel=false){if(!gesture)return;const g=gesture;gesture=null;overlay.hidden=true;scroll.classList.remove('marqueeSelecting');if(tracks.hasPointerCapture(g.id))tracks.releasePointerCapture(g.id);const next=cancel?g.before:g.moved?g.next:marqueeSelection(g.before,[],null,g.modifiers);paint(next);setSelection(next)}
 function down(e){if(e.button!==0||!e.target.matches('.lane')||e.clientX<viewport().left)return;e.preventDefault();gesture={id:e.pointerId,before:structuredClone(getSelection()),start:point(e),origin:{clientX:e.clientX,clientY:e.clientY},last:{clientX:e.clientX,clientY:e.clientY},modifiers:{shiftKey:e.shiftKey,ctrlKey:e.ctrlKey},moved:false,next:[]};tracks.setPointerCapture(e.pointerId);scroll.classList.add('marqueeSelecting')}
 function up(e){if(gesture?.id!==e.pointerId)return;move(e);finish()}
 function cancel(e){if(gesture?.id===e.pointerId)finish(true)}
 function key(e){if(!gesture)return;if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();finish(true)}else if(['Delete','Backspace',' '].includes(e.key)||e.ctrlKey){e.preventDefault();e.stopImmediatePropagation()}}
 const blur=()=>finish(true);
 tracks.addEventListener('pointerdown',down);document.addEventListener('pointermove',move);document.addEventListener('pointerup',up);document.addEventListener('pointercancel',cancel);tracks.addEventListener('lostpointercapture',cancel);scroll.addEventListener('scroll',preview);document.addEventListener('keydown',key,true);window.addEventListener('blur',blur);
 return {cancel:()=>finish(true),destroy(){finish(true);tracks.removeEventListener('pointerdown',down);document.removeEventListener('pointermove',move);document.removeEventListener('pointerup',up);document.removeEventListener('pointercancel',cancel);tracks.removeEventListener('lostpointercapture',cancel);scroll.removeEventListener('scroll',preview);document.removeEventListener('keydown',key,true);window.removeEventListener('blur',blur);overlay.remove()}};
}
