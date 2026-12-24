import {shiftShotBody} from './shot-clips.mjs';
import {resolveActorClip,shiftActionKeys} from './action-retiming.mjs';

export function detailedTarget(c,selection,frame=0){
 if(selection.kind==='actor'){const root=c.actors[selection.id];return selection.clipId==='primary'?root:selection.clipId?[root,...(root?.clips||[])].find(x=>x?.id===selection.clipId):resolveActorClip(root,frame)}
 if(selection.kind==='event')return c.events.find(e=>e.id===selection.id);
 if(selection.kind==='camera'||selection.kind==='focus')return selection.clipId?c.camera[selection.kind==='camera'?'clips':'focusClips']?.find(x=>x.id===selection.clipId):null;
 return null;
}
export function detailedRange(c,selection,frame=0){const x=detailedTarget(c,selection,frame);return x?{start:x.start,end:selection.kind==='event'?x.start+x.duration:x.end}:null}
// Explicit move keeps the duration and shifts keys. Trimming leaves key times intact.
// All validation precedes mutation, so a rejected edit is also safe outside History.
export function setDetailedTiming(c,selection,{start,end,mode='trim'},frame=0){
 const x=detailedTarget(c,selection,frame);if(!x)throw Error('请选择可编辑时间的词条');
 if(!['move','trim'].includes(mode))throw Error('时间编辑方式无效');
 if(mode==='move')end=start+(selection.kind==='event'?x.duration:x.end-x.start);
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start)throw Error('起止帧必须为整数，且满足 0 ≤ 起始 < 结束');
 const delta=start-x.start,body=x.camera||x;
 if(mode==='move'){
  if(selection.kind==='actor')shiftActionKeys(x,delta);else shiftShotBody(body,delta);
 }
 x.start=start;if(selection.kind==='event')x.duration=end-start;else x.end=end;
 return x;
}
export function secondsToFrame(seconds,fps){if(!Number.isFinite(seconds)||!Number.isFinite(fps)||fps<=0)throw Error('时间和帧率必须为有限数值');return Math.round(seconds*fps)}
export function focalFromFov(fov,sensor=36){if(!Number.isFinite(fov)||fov<=0||fov>=180||!Number.isFinite(sensor)||sensor<=0)throw Error('视野角或传感器宽度无效');return sensor/(2*Math.tan(fov*Math.PI/360))}
export function fovFromFocal(focal,sensor=36){if(!Number.isFinite(focal)||focal<=0||!Number.isFinite(sensor)||sensor<=0)throw Error('焦距和传感器宽度必须大于零');return 360/Math.PI*Math.atan(sensor/(2*focal))}
export const SOUND_TYPE_OPTIONS=[... 'acfopsmvccg'].map((prefix,value)=>({value,label:`${value} · ${prefix} 前缀${value===4?'（地图声效）':value===1?'（角色声效）':value===7?'（语音）':''}`}));
export const CANONICAL_NATIVE_FIELDS=new Set(['seType','seId','sfxId','sfxID','effectId','fxId','dmypolyId','slotNo']);
export function parseNativeScalar(original,text){
 if(typeof original==='boolean'){if(text!=='true'&&text!=='false')throw Error('布尔值只能为 true 或 false');return text==='true'}
 // JSON numbers do not preserve MQB's Float/Int type (e.g. Float 0 reads as 0).
 // Exact native type and range validation belongs to the typed MQB exporter.
 if(typeof original==='number'){if(!String(text).trim())throw Error('数值不能为空');const v=Number(text);if(!Number.isFinite(v))throw Error('请输入有效数值');return v}
 if(typeof original==='string')return String(text);
 throw Error('只支持原生数值、布尔和文本字段');
}
export function setNativeOverride(event,name,text){
 if(!Object.hasOwn(event.native?.fields||{},name)||CANONICAL_NATIVE_FIELDS.has(name))throw Error('此字段请使用上方常用参数编辑');
 const value=parseNativeScalar(event.native.fields[name],text);event.nativeOverrides={...(event.nativeOverrides||{}),[name]:value};return value;
}
