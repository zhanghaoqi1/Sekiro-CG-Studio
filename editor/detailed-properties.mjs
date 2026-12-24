import {sourceTrimPlan,trimActionSource} from './core/action-retiming.mjs';
import {detailedTarget,detailedRange,setDetailedTiming,secondsToFrame,focalFromFov,fovFromFocal,SOUND_TYPE_OPTIONS,CANONICAL_NATIVE_FIELDS,setNativeOverride} from './core/detailed-properties.mjs';
import {evaluateCamera} from './core/evaluate.mjs';
const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e};
function section(parent,title){const d=node('details'),s=node('summary',title);d.className='detailed-properties';d.append(s);parent.append(d);return d}
function hint(parent,text){const p=node('p',text);p.className='hint';parent.append(p)}
function read(parent,label,value){const row=node('div'),name=node('span',label),v=node('output',String(value??'—'));row.className='detail-readonly';row.append(name,v);parent.append(row)}
function control(parent,label,value,change,{type='number',step='any',options,min,max}={},report){const row=node('label',label);row.className='field';const i=node(options?'select':'input');if(options){for(const o of options){const option=node('option',o.label);option.value=o.value;i.append(option)}}else{i.type=type;i.step=step;if(min!==undefined)i.min=min;if(max!==undefined)i.max=max}i.value=String(value??'');i.onchange=()=>{try{const v=options||type==='text'?i.value:Number(i.value);if(type==='number'&&!options&&(!i.value.trim()||!Number.isFinite(v)))throw Error('请输入有限数值');change(v)}catch(e){i.value=String(value??'');report?.(e.message)}};row.append(i);parent.append(row);return i}
function action(parent,label,fn,report){const b=node('button',label);b.type='button';b.onclick=async()=>{b.disabled=true;try{await fn()}catch(e){report?.(e.message)}finally{b.disabled=false}};parent.append(b);return b}

/** Append after the main inspector. All mutations go through the application's History edit callback.
 * getCut must return the actual cut (not a shallow merged curveCut).
 * cameraEdit/cameraAnglesEdit should use the application's existing keyframe writers.
 */
export function renderDetailedProperties(parent,api){
 const {getProject,getCut,getSelected,getFrame,edit,status}=api,p=getProject(),c=getCut(),s=structuredClone(getSelected()),frame=getFrame(),fps=p.fps;
 if(!['actor','camera','focus','event'].includes(s.kind))return;
 const target=detailedTarget(c,s,frame),report=message=>status?.('参数未更新：'+message);
 const change=fn=>edit(project=>{const cut=project.cuts.find(x=>x.id===c.id);if(!cut)throw Error('分镜已不存在');fn(project,cut,detailedTarget(cut,s,frame))});
 const field=(box,label,value,fn,options)=>control(box,label,value,fn,options,report);
 const range=detailedRange(c,s,frame);
 if(range){
  const d=section(parent,'精确时间 · 帧 / 秒'),duration=range.end-range.start;
  const timing=(start,end,mode='trim')=>change((_p,cut)=>setDetailedTiming(cut,s,{start,end,mode},frame));
  field(d,'移动到起始帧（保持长度）',range.start,v=>timing(v,undefined,'move'),{step:1,min:0});
  if(s.kind==='actor'){
   field(d,'左端右移帧数（负数恢复）',0,v=>change((project,cut,clip)=>trimActionSource(clip,sourceTrimPlan(clip,v,cut.duration,project.assets[clip.assetId].animation,fps))),{step:1});
   read(d,'源动作起始帧',Number(target.sourceStart.toFixed(4)));
  }else field(d,'裁剪起始帧',range.start,v=>timing(v,range.end),{step:1,min:0});
  field(d,'结束帧（范围边界）',range.end,v=>timing(range.start,v),{step:1,min:1});
  field(d,'持续帧',duration,v=>timing(range.start,range.start+v),{step:1,min:1});
  field(d,'移动到起始秒（保持长度）',range.start/fps,v=>timing(secondsToFrame(v,fps),undefined,'move'),{min:0});
  field(d,'结束秒',range.end/fps,v=>timing(range.start,secondsToFrame(v,fps)),{min:0});
  read(d,'持续秒',(duration/fps).toFixed(6));read(d,'工程帧率',`${fps} FPS`);
  hint(d,'秒数按工程帧率四舍五入。移动会同步平移动作 / 相机关键帧与路径时间；动作头部裁剪会按帧率和变速曲线换算源帧，只移动左端，结束帧固定。同角色动作重叠时自动平滑混合，短动作完全嵌入时会淡回原动作。');
 }else if(s.kind==='camera'||s.kind==='focus'){
  const d=section(parent,'基础轨道时间');const span=c.camera[s.kind==='camera'?'baseCameraRange':'baseFocusRange']||{start:0,end:c.duration};read(d,'范围',`${span.start}–${span.end} 帧 · ${((span.end-span.start)/fps).toFixed(3)} 秒`);hint(d,'可直接拖动时间轴上的基础轨道和两端。只播放分镜结束线以内的部分。');
 }
 if(s.kind==='actor'&&target){
  const asset=p.assets[target.assetId],a=p.actors.find(x=>x.id===s.id),d=section(parent,'动作资源与源时间');
  read(d,'角色实例',a?.resourceName);read(d,'动作资源',asset?.member||asset?.label||target.assetId);read(d,'角色 / 动作库',asset?.character||a?.animationBank);read(d,'源动作总帧数',asset?.animation?.frames);const sourceFps=asset?.animation?.fps||fps;read(d,'源动作帧率',`${sourceFps} FPS`);
  field(d,'源动作起始秒',(target.sourceStart||0)/sourceFps,v=>{if(v<0)throw Error('源动作起始时间不能小于零');change((_p,_c,t)=>t.sourceStart=v*sourceFps)},{min:0});
  hint(d,'源时间采用动作资源的帧率；修改此项与上方“源动作起始帧”完全对应，动作速度、循环与变速曲线继续生效。');
 }
 if(s.kind==='event'&&target){
  if(target.kind==='sound'){
   const d=section(parent,'声音类型与游戏依赖');field(d,'事件类型 / 文件前缀',target.soundType,v=>change((_p,_c,t)=>t.soundType=Number(v)),{options:SOUND_TYPE_OPTIONS});
   hint(d,'类型决定原生事件名前缀，ID、声音库和地图必须匹配。声音库提示用于查找与试听，游戏中仍须加载实际依赖库。');
   if(api.inspectAudio)action(d,'检查声音库与游戏依赖',async()=>{const result=await api.inspectAudio(target,p);if(!d.isConnected)return;let out=d.querySelector('pre');if(!out){out=node('pre');d.append(out)}out.textContent=['事件：'+(result.event||'—'),'事件库：'+(result.fev||'—'),'波形库：'+(result.bank||'—'),'可用变体：'+(result.variants??'—'),...(result.runtimeWarnings?.length?result.runtimeWarnings.map(w=>'游戏依赖提示：'+w):['依赖检查：未发现跨地图库问题；游戏内播放仍需确认。'])].join('\n');status?.('声音依赖检查完成')},report);
  }
  const fields=Object.entries(target.native?.fields||{}).filter(([name,value])=>!CANONICAL_NATIVE_FIELDS.has(name)&&['number','boolean','string'].includes(typeof value));
  if(fields.length){const d=section(parent,'原生高级参数 · 保留原始记录');hint(d,'以下名称来自原生 MQB。未确认用途的字段保留原名；修改会随工程导出，先用副本验证。重置会移除覆盖，保留导入时原始值。');
   for(const [name,original] of fields){const active=Object.hasOwn(target.nativeOverrides||{},name),current=active?target.nativeOverrides[name]:original,group=node('div');group.className='native-detail-field';d.append(group);field(group,`${name} · ${typeof original}`,current,v=>change((_p,_c,t)=>setNativeOverride(t,name,String(v))),{type:'text',...(typeof original==='boolean'?{options:[{value:'true',label:'true'},{value:'false',label:'false'}]}:{})});read(group,'原始值',original);if(active)action(group,'重置此字段',()=>change((_p,_c,t)=>{delete t.nativeOverrides[name];if(!Object.keys(t.nativeOverrides).length)delete t.nativeOverrides}),report)}
  }
 }
 if(s.kind==='camera'||s.kind==='focus'){
  const entry=target?.camera||target||c.camera,k=api.getEvaluatedCamera?.()||evaluateCamera(c,frame),d=section(parent,s.kind==='camera'?'镜头与焦点测量':'焦点目标与距离');
  if(s.kind==='camera'&&api.cameraEdit){const sensor=entry.lensSensorWidthMM||36;field(d,'换算用传感器宽度（mm）',sensor,v=>{if(!Number.isFinite(v)||v<=0)throw Error('传感器宽度必须大于零');change((_p,cut,t)=>(t?.camera||t||cut.camera).lensSensorWidthMM=v)},{min:.01});field(d,'当前焦距（mm，换算水平视野角）',focalFromFov(k.fovH,sensor),v=>{const fov=fovFromFocal(v,sensor);if(fov<5||fov>150)throw Error('换算后的水平视野角须在 5–150 度');api.cameraEdit('fovH',fov)},{min:.01});hint(d,'传感器宽度仅作为焦距换算元数据；焦距修改会写入真实水平视野角关键帧。');if(api.cameraAngles&&api.cameraAnglesEdit){const angles=api.cameraAngles();field(d,'当前相机横滚 Roll（度，YXZ）',angles[2],v=>api.cameraAnglesEdit([angles[0],angles[1],v]))}}
  if(Array.isArray(k.position)&&Array.isArray(k.focus)){read(d,'当前焦点坐标',k.focus.map(v=>v.toFixed(4)).join(', '));read(d,'相机到焦点距离',`${Math.hypot(...k.focus.map((v,i)=>v-k.position[i])).toFixed(4)} 游戏单位`);hint(d,'读数按打开属性面板时的当前帧采样；持续跟随角色时，实际视口焦点由目标骨骼计算。')}
  if(s.kind==='focus'){
   const actors=p.actors.filter(a=>!a.helper&&c.actors[a.id]);field(d,'持续对焦角色',entry.focusTarget?.actorId||'',v=>change((_p,cut,t)=>{(t?.camera||t||cut.camera).focusTarget=v?{actorId:v,boneIndex:0}:null}),{options:[{value:'',label:'使用手动焦点曲线'},...actors.map(a=>({value:a.id,label:a.label}))]});
   const focus=entry.focusTarget,binding=focus&&c.actors[focus.actorId],asset=binding&&p.assets[binding.assetId];if(asset?.skeleton)field(d,'目标骨骼',focus.boneIndex,v=>change((_p,cut,t)=>(t?.camera||t||cut.camera).focusTarget.boneIndex=Number(v)),{options:asset.skeleton.names.map((name,i)=>({value:i,label:`${i} · ${name}`}))});
  }
 }
}
