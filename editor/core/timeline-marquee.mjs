import {timelineSelectionKey} from './timeline-selection.mjs';
export const marqueeRect=(a,b)=>({left:Math.min(a.x,b.x),right:Math.max(a.x,b.x),top:Math.min(a.y,b.y),bottom:Math.max(a.y,b.y)});
export function marqueeSelection(current,candidates,rect,{shiftKey=false,ctrlKey=false}={}){
 const hits=candidates.filter(c=>c.right>c.left&&c.bottom>c.top&&rect.right>rect.left&&rect.bottom>rect.top&&c.left<rect.right&&c.right>rect.left&&c.top<rect.bottom&&c.bottom>rect.top).map(c=>c.selection);
 const keys=new Set(hits.map(timelineSelectionKey));
 const next=ctrlKey?current.filter(s=>!keys.has(timelineSelectionKey(s))):shiftKey?[...current,...hits]:hits;
 return structuredClone([...new Map(next.map(s=>[timelineSelectionKey(s),s])).values()]);
}
