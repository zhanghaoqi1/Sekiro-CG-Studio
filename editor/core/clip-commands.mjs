import {copyClip} from './clip-transfer.mjs';
import {deleteTimelineClip} from './clip-delete.mjs';
/** Clipboard publication must succeed before destructive edit; one caller-owned History transaction. */
export async function cutTimelineSelection({project,cutId,selection,frame=0,writeClipboard,isCurrent=()=>true,commit}){
 const payload=copyClip(project,cutId,selection);
 await writeClipboard(payload);
 if(!isCurrent())return {deleted:false,copied:true};
 let result;commit(draft=>{result=deleteTimelineClip(draft,cutId,selection,{frame})});
 return {...result,copied:true};
}
