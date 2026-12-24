import {bakeRotationEuler} from './rotation-curves.mjs';
import {evaluateCamera,interpolateKeys,quaternionSlerp} from './evaluate.mjs';
import {resolveActorSubject,aimCameraRotation} from './camera-subjects.mjs';

const CHANNELS=['position','rotation','focus','fovH','blur'];
const MAX_SAMPLES=100000;
function valueCheck(value,channel){
 const size=channel==='rotation'?4:['position','focus'].includes(channel)?3:0;
 if(size?(!Array.isArray(value)||value.length!==size||!value.every(Number.isFinite)):!Number.isFinite(value))throw Error(`Invalid camera ${channel} / 摄像机通道数值无效`);
 if(channel==='rotation'&&Math.abs(Math.hypot(...value)-1)>1e-5)throw Error('Camera rotation must be a unit quaternion / 旋转必须为单位四元数');
 if(channel==='fovH'&&(value<=0||value>=180))throw Error('Camera field of view must be between 0 and 180 / 视角超出范围');
 if(channel==='blur'&&value<0)throw Error('Preview blur must be nonnegative / 预览模糊不能为负数');
}
function targetCheck(cut){
 if(!Number.isSafeInteger(cut?.duration)||cut.duration<1)throw Error('Invalid cut duration / 分镜时长无效');
 if(!cut.camera||typeof cut.camera!=='object'||Array.isArray(cut.camera))throw Error('Invalid camera / 摄像机数据无效');
 if(cut.camera.previewUnavailable)throw Error('当前摄像机预览不可用，无法生成镜头；请先使用可预览的摄像机轨道。');
 if(cut.camera.keys!=null&&(typeof cut.camera.keys!=='object'||Array.isArray(cut.camera.keys)))throw Error('Invalid camera keys / 摄像机关键帧无效');
 return cut.camera;
}
function sampleFrames(cut,start,end,step=1,allowSingle=false){
 targetCheck(cut);
 if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end>cut.duration||(allowSingle?end<start:end<=start))throw Error('Invalid integer frame range within 0..duration / 整数帧范围无效');
 if(!Number.isSafeInteger(step)||step<1)throw Error('Step must be a positive integer / 帧间隔必须为正整数');
 const span=end-start,count=Math.floor(span/step)+1+(span%step?1:0);
 if(count>MAX_SAMPLES)throw Error(`Camera motion exceeds ${MAX_SAMPLES} samples / 摄像机采样超过上限`);
 return Array.from({length:count},(_,i)=>i===count-1?end:start+i*step);
}
function easingFunction(easing){
 const functions={linear:t=>t,smooth:t=>t*t*(3-2*t),easeIn:t=>t*t,easeOut:t=>t*(2-t)};
 if(!Object.hasOwn(functions,easing))throw Error('Invalid camera easing / 摄像机缓动类型无效');
 return functions[easing];
}
function snapshot(shot,channels){
 if(!shot||typeof shot!=='object')throw Error('Missing camera snapshot / 缺少摄像机快照');
 return Object.fromEntries(channels.map(channel=>{valueCheck(shot[channel],channel);return [channel,structuredClone(shot[channel])]}));
}
function sourceKeys(camera,channel,cut,reading=true){
 const keys=camera.keys?.[channel]??[];
 if(!Array.isArray(keys))throw Error(`Invalid camera ${channel} key array / 摄像机关键帧数组无效`);
 // Trimmed clips retain interpolation neighbours. Only sample readers need their values.
 const label={position:'位置',rotation:'旋转',focus:'焦点',fovH:'视野角',blur:'模糊'}[channel];
 for(const key of keys){
  const frame=key?.frame;
  const where=(cut.name||cut.id||'当前分镜')+' · '+label+' · '+String(frame)+' 帧';
  if(!(Number.isSafeInteger(frame)||(key?.fractionalTiming&&Number.isFinite(frame)&&Math.abs(frame)<Number.MAX_SAFE_INTEGER))||(frame<0&&!key.contextOnly))
   throw Error('Invalid camera key frame / 摄像机关键帧无效（'+where+'），请检查帧号和裁剪标记。');
  if(reading)try{valueCheck(key.value,channel)}catch(error){throw Error(where+' · '+error.message)}
 }
 if(!reading)return;
 return [...keys].sort((a,b)=>a.frame-b.frame);
}
// Sample immutable neighboring records, avoiding a sort of all source keys for
// each baked frame. Preserve hold, smooth and Bezier evaluation semantics.
function sampler(cut,channel){
 const camera=cut.camera;
 const keys=sourceKeys(camera,channel,cut),base=structuredClone(camera[channel]);
 if(!keys.length)valueCheck(base,channel);
 return frame=>{
  let lo=0,hi=keys.length;
  while(lo<hi){const mid=Math.floor((lo+hi)/2);if(keys[mid].frame<frame)lo=mid+1;else hi=mid}
  const neighbors=lo===0?keys.slice(0,1):lo===keys.length?keys.slice(-1):[keys[lo-1],keys[lo]];
  const value=interpolateKeys(neighbors,frame,base,channel==='rotation');valueCheck(value,channel);return value;
 };
}
function prepare(cut,channels){for(const channel of channels)sourceKeys(cut.camera,channel,cut,false);return Object.fromEntries(channels.map(channel=>[channel,[]]))}
function add(staged,frame,values){
 for(const channel of Object.keys(staged)){valueCheck(values[channel],channel);staged[channel].push({frame,value:structuredClone(values[channel]),mode:'linear'})}
}
function finish(cut,frames,staged,warnings=[]){
 const camera=cut.camera;let source=camera;
 if(staged.rotation&&camera.keys?.rotationEuler?.length){source=structuredClone(camera);bakeRotationEuler({...cut,camera:source});warnings=[...warnings,'角度曲线已采样为旋转关键帧；可撤销恢复曲线。']}
 const channels=Object.keys(staged),start=frames[0],end=frames.at(-1),next={...source.keys};
 for(const channel of channels)next[channel]=[...(source.keys?.[channel]??[]).filter(key=>key.frame<start||key.frame>end),...staged[channel]].sort((a,b)=>a.frame-b.frame);
 const result={frames,count:frames.length,channels,warnings:[...new Set(warnings)]};
 // All validation, sampling and allocation above must succeed before writing.
 camera.keys=next;
 if(channels.includes('focus'))camera.focusTarget=null;
 return result;
}
function blend(a,b,t){return a.map((value,i)=>value+(b[i]-value)*t)}

/** All helpers stage complete edits before mutation. Call a helper once inside
 * History.edit to create one undo transaction. Bounds are inclusive 0..duration;
 * return {frames,count,channels,warnings}, with count capped at 100000 frames.
 * Replaced keys use linear interpolation; records outside the range and other
 * channels retain their metadata. Explicit focus disables the live focusTarget.
 */
export function stampCameraShot(cut,frame,shot){
 if(cut.camera.path?.enabled)throw Error('机位由三维路径驱动，请先停用或烘焙路径。');
 const frames=sampleFrames(cut,frame,frame,1,true),channels=CHANNELS.filter(channel=>channel!=='blur'||shot?.blur!==undefined);
 const values=snapshot(shot,channels),staged=prepare(cut,channels);
 add(staged,frame,values);return finish(cut,frames,staged,shot.warnings??[]);
}

/** Snapshot endpoints require all five camera channels, including preview blur.
 * Quaternion rotations must be normalized and use shortest-arc slerp.
 */
export function applyTwoPointCamera(cut,{start,end,from,to,easing='smooth',step=1}={}){
 if(cut.camera.path?.enabled)throw Error('机位由三维路径驱动，请先停用或烘焙路径。');
 const frames=sampleFrames(cut,start,end,step),ease=easingFunction(easing),a=snapshot(from,CHANNELS),b=snapshot(to,CHANNELS),staged=prepare(cut,CHANNELS);
 for(const frame of frames){
  const t=ease((frame-start)/(end-start)),values={};
  for(const channel of CHANNELS)values[channel]=channel==='rotation'?quaternionSlerp(a[channel],b[channel],t):Array.isArray(a[channel])?blend(a[channel],b[channel],t):a[channel]+(b[channel]-a[channel])*t;
  add(staged,frame,values);
 }
 return finish(cut,frames,staged,[...(from.warnings??[]),...(to.warnings??[])]);
}

/** Aim/focus at each frame's evaluated actor point using the original camera
 * position curve. Actor bindings, poses and camera position remain untouched.
 */
export function applyAutoAim(project,cut,{actorId,region='upper',boneIndex=null,start,end,aim=true,focus=true}={}){
 const frames=sampleFrames(cut,start,end,1,true);
 if(typeof aim!=='boolean'||typeof focus!=='boolean'||(!aim&&!focus))throw Error('Select aim or focus / 至少选择朝向或焦点');
 const channels=[...(aim?['rotation']:[]),...(focus?['focus']:[])],staged=prepare(cut,channels),position=aim?(cut.camera.path?.enabled?frame=>evaluateCamera(cut,frame).position:sampler(cut,'position')):null,warnings=[];
 for(const frame of frames){
  const subject=resolveActorSubject(project,cut,{actorId,frame,region,boneIndex}),values={};
  warnings.push(...(subject.warnings??[]));
  if(aim)values.rotation=aimCameraRotation(position(frame),subject.point);
  if(focus)values.focus=subject.point;
  add(staged,frame,values);
 }
 return finish(cut,frames,staged,warnings);
}

/** Sample both moving targets at every frame, then blend their world points.
 * previewBlur is an approximate viewport DOF strength, not game GPARAM strength;
 * pass null to leave blur unchanged. Never changes camera rotation or position.
 */
export function applyRackFocus(project,cut,{fromTarget,toTarget,start,end,easing='smooth',previewBlur=40}={}){
 const frames=sampleFrames(cut,start,end),ease=easingFunction(easing);
 if(!fromTarget||!toTarget)throw Error('Rack focus needs two actor targets / 拉焦需要两个目标');
 if(previewBlur!==null)valueCheck(previewBlur,'blur');
 const channels=previewBlur===null?['focus']:['focus','blur'],staged=prepare(cut,channels),warnings=[];
 if(previewBlur!==null)warnings.push('景深模糊仅为预览近似；游戏内 GPARAM 强度需要单独验证 / Preview DOF is approximate');
 for(const frame of frames){
  const a=resolveActorSubject(project,cut,{...fromTarget,frame}),b=resolveActorSubject(project,cut,{...toTarget,frame});
  warnings.push(...(a.warnings??[]),...(b.warnings??[]));
  add(staged,frame,{focus:blend(a.point,b.point,ease((frame-start)/(end-start))),blur:previewBlur});
 }
 return finish(cut,frames,staged,warnings);
}
