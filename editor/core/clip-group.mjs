import {shiftShotBody} from './shot-clips.mjs';
import {moveBaseLane} from './timeline.mjs';
import {shiftActionKeys} from './action-retiming.mjs';
import {detailedTarget} from './detailed-properties.mjs';
import {copyClip,validateClipPayload,applyClipPayload} from './clip-transfer.mjs';
import {deleteTimelineClip} from './clip-delete.mjs';
import {validateProject} from './project.mjs';
import {timelineSelectionKey} from './timeline-selection.mjs';
const clone=x=>structuredClone(x),fail=s=>{throw Error(s)};
const unique=items=>[...new Map(items.map(s=>[timelineSelectionKey(s),s])).values()];
export function validateTimelineGroup(payload){
 if(payload?.version!==1||payload.kind!=='batch'||!Number.isFinite(payload.fps)||payload.fps<1||payload.fps>240||!Number.isFinite(payload.data?.originFrame)||payload.data.originFrame<0||!Array.isArray(payload.data.items)||!payload.data.items.length||payload.data.items.length>512)fail('无效的批量词条剪贴板');
 const assets=new Map(),actors=new Map();
 for(const item of payload.data.items){if(!Number.isFinite(item.start)||item.start<payload.data.originFrame||item.payload?.fps!==payload.fps)fail('无效的批量词条时间');validateClipPayload(item.payload);for(const [map,entries] of [[assets,Object.entries(item.payload.assets)],[actors,item.payload.actors.map(a=>[a.id,a])]])for(const [id,value] of entries){const bytes=JSON.stringify(value);if(map.has(id)&&map.get(id)!==bytes)fail('批量词条依赖定义冲突');map.set(id,bytes)}}
 return payload;
}
export function copyTimelineGroup(project,cutId,selections){
 const items=unique(selections).map(selection=>{const payload=copyClip(project,cutId,selection);return {start:payload.kind==='actor'?payload.data.binding.start:payload.data.originFrame||0,payload}});
 const payload={version:1,kind:'batch',fps:project.fps,assets:{},actors:[],data:{originFrame:Math.min(...items.map(x=>x.start)),items}};validateTimelineGroup(payload);return payload;
}
export function pasteTimelineGroup(project,cutId,payload,{frame=0,targetActorId=null}={}){
 validateTimelineGroup(payload);if(!Number.isSafeInteger(frame)||frame<0)fail('粘贴位置必须为非负整数帧');
 const draft=clone(project),context={assetMap:new Map(),actors:new Map(),selectedActors:new Set(payload.data.items.filter(x=>x.payload.kind==='actor').map(x=>x.payload.data.actorId))};
 if(targetActorId&&context.selectedActors.size===1)context.targets=new Map([[[...context.selectedActors][0],targetActorId]]);
 const results=payload.data.items.map(item=>applyClipPayload(draft,cutId,item.payload,{frame:frame+(item.start-payload.data.originFrame)*project.fps/payload.fps,context}));
 validateProject(draft);Object.assign(project,draft);return {kind:'batch',start:frame,results};
}
export function deleteTimelineGroup(project,cutId,selections,options={}){
 const draft=clone(project),items=unique(selections),c=draft.cuts.find(c=>c.id===cutId);if(!c||!items.length)fail('请选择词条');
 // Resolve all original identities before promotion. Delete every additional action
 // before its primary, so a promoted binding is never confused with the removed root.
 const resolved=items.map(s=>{copyClip(draft,cutId,s);if(s.kind!=='actor')return {...s};const b=c.actors[s.id];return {...s,clipId:s.clipId||b.id||'primary',primary:!s.clipId||s.clipId==='primary'||s.clipId===b.id}});
 resolved.sort((a,b)=>Number(!!a.primary)-Number(!!b.primary));let result;
 for(const {primary,...selection}of resolved)result=deleteTimelineClip(draft,cutId,selection,options);
 validateProject(draft);Object.assign(project,draft);return {...result,selection:items.length>1?null:result.selection,count:items.length};
}

export function shiftTimelineGroup(project,cutId,selections,delta){
 if(!Number.isSafeInteger(delta))fail('偏移帧必须为整数');
 const draft=clone(project),cut=draft.cuts.find(c=>c.id===cutId);if(!cut||!selections.length)fail('请选择词条');
 for(const selection of unique(selections)){
  const target=detailedTarget(cut,selection);if(!target){
   if(!['camera','focus'].includes(selection.kind)||selection.clipId)fail('找不到词条');
   const range=cut.camera[selection.kind==='camera'?'baseCameraRange':'baseFocusRange']||{start:0,end:cut.duration};
   if(range.start+delta<0)fail('词条起点不能早于第 0 帧');
   moveBaseLane(cut,selection.kind,range.start+delta,range.end-range.start,'move');continue
  }
  const end=selection.kind==='event'?target.start+target.duration:target.end;
  if(target.start+delta<0||!Number.isSafeInteger(Math.ceil(end+delta)))fail('词条起点不能早于第 0 帧');
  const body=target.camera||target;target.start+=delta;if(selection.kind!=='event')target.end+=delta;
  if(selection.kind==='actor')shiftActionKeys(body,delta);else shiftShotBody(body,delta);
 }
 validateProject(draft);Object.assign(project,draft);return {count:selections.length,delta};
}
