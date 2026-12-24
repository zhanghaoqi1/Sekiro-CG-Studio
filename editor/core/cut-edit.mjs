import {evaluateCamera} from './evaluate.mjs';
import {ensureCueTracks} from './cue-tracks.mjs';

export const cutNameAt=index=>'cut'+String((index+1)*10).padStart(4,'0');
export const nextCutName=project=>cutNameAt(project.cuts.length);
export function numberCuts(project){
 project.cuts.forEach((cut,i)=>{
  if(cut.name&&!/^cut[0-9]+$/i.test(cut.name)&&!cut.note)cut.note=cut.name;
  cut.name=cutNameAt(i);
 });
}
export function moveCut(project,id,to){
 const from=project.cuts.findIndex(c=>c.id===id);
 if(from<0||!Number.isSafeInteger(to)||to<0||to>=project.cuts.length)throw Error('分镜排序位置无效');
 const [cut]=project.cuts.splice(from,1);
 project.cuts.splice(to,0,cut);
 numberCuts(project);
}
// Construct from defaults, never from an imported cut or its native provenance.
export function createBlankCut(project,{afterCutId,name,duration=150}={}){
 if(!Number.isSafeInteger(duration)||duration<1)throw Error('分镜帧数必须是正整数');
 const index=afterCutId===undefined?project.cuts.length-1:project.cuts.findIndex(c=>c.id===afterCutId);
 if(afterCutId!==undefined&&index<0)throw Error('分镜不存在');
 const [x,y,z]=project.anchor||[0,0,0];
 const cut={id:crypto.randomUUID(),name:name?.trim()||nextCutName(project),duration,transition:{mode:'cut'},actors:{},camera:{position:[x,y+1.6,z-4],rotation:[0,1,0,0],fovH:55,focus:[x,y+1,z],focusTarget:null,blur:0,keys:{},baseClipEnabled:false,baseFocusClipEnabled:false},events:[]};
 // New content inherits the preceding shot's look, not its actors or motion.
 const previous=project.cuts[index];
 if(previous?.nativeGparam){cut.nativeGparam=structuredClone(previous.nativeGparam);for(const g of Object.values(cut.nativeGparam.groups||{}))if(g.values&&!g.seedOnly){g.mode='override';g.references=[]}}
 const look=previous&&evaluateCamera(previous,previous.duration).nativeDof;
 if(look?.values){cut.camera.nativeDof=structuredClone(look);cut.camera.nativeDof.mode='override';delete cut.camera.nativeDof.segments;cut.camera.nativeDof.references=[]}
 ensureCueTracks(cut);project.cuts.splice(index+1,0,cut);numberCuts(project);return cut;
}

// Pure project mutation: call inside History.edit so deletion is one reversible action.
export function deleteCut(project,id,{selectedCutId=id,frame=0}={}){
 const index=project.cuts.findIndex(c=>c.id===id);
 if(index<0)throw Error('分镜不存在');
 if(project.cuts.length<=1)throw Error('工程至少保留一个分镜；请先创建新分镜');
 project.cuts.splice(index,1);numberCuts(project);
 const selected=project.cuts.find(c=>c.id===selectedCutId)||project.cuts[Math.min(index,project.cuts.length-1)];
 return {cutId:selected.id,frame:Math.min(selected.duration,Math.max(0,Number.isFinite(frame)?frame:0))};
}
