export const timelineSelectionKey=s=>JSON.stringify([s.kind,s.id||null,s.clipId||null]);
export function clickTimelineSelection(current,target,{shiftKey=false,ctrlKey=false}={}){
 const key=timelineSelectionKey(target),rest=current.filter(s=>timelineSelectionKey(s)!==key);
 if(ctrlKey)return rest;
 if(shiftKey)return [...rest,structuredClone(target)];
 return [structuredClone(target)];
}
