import {createStudioUI} from './studio-ui.mjs'
import {writeSelectionKeys,actorClip} from './core/selection-keys.mjs'
function group(box,name,expanded=false){
 const mark=document.createElement('span')
 mark.dataset.group=name;mark.dataset.expanded=String(expanded)
 box.append(mark)
}
function revealPanel(id){
 if(!$(id))selectCamera()
 const panel=$(id)
 if(!panel)return
 const group=panel.closest('details.studioGroup')
 if(group)group.open=true
 ;(group||panel).scrollIntoView({block:'start'})
}
import {opacityPanel} from './model-opacity.mjs';
import {renderMotionFX} from './motion-fx-panel.mjs';
import {applyCutLens} from './core/native-dof.mjs';
import {resizeShotEntry,splitShotClip} from './core/shot-clips.mjs';
import {cameraEditTarget,editableShotPosition} from './core/evaluate.mjs';
import {splitAction,alignSeam,previousAction,alignTrack} from './core/action-tools.mjs';
import {addAction} from './core/cg-motion-import.mjs';
import {prioritizePreview} from './core/evaluate.mjs';
import {renderModelMasksPanel} from './model-masks-panel.mjs';
import {renderTransitionsPanel} from './transitions-panel.mjs';
import {renderNativeGparamPanel} from './native-gparam-panel.mjs';
import {createCueTrackUI,cueTrackRows} from './cue-tracks.mjs';
import {ensureCueTracks} from './core/cue-tracks.mjs';
import {SceneTransformPanel} from './scene-transform-panel.mjs';
import {MqbPanel} from './mqb-panel.mjs';
import {createTimelineMarquee} from './timeline-marquee.mjs';
import {renderDetailedProperties} from './detailed-properties.mjs';
import {copyTimelineGroup,pasteTimelineGroup,deleteTimelineGroup,shiftTimelineGroup} from './core/clip-group.mjs';
import {LightPlacement} from './light-placement.mjs';
import {renderLight,lightRows,addLight,splitLight,checkLights} from './actor-light.mjs';
import {clickTimelineSelection,timelineSelectionKey} from './core/timeline-selection.mjs';
import {restoreEditedBaseClips} from './core/clip-edit.mjs';
import {createTimelineView} from './timeline-view.mjs';
import {deleteTimelineClip} from './core/clip-delete.mjs';
import {cutTimelineSelection} from './core/clip-commands.mjs';
import {copyClip,pasteClip} from './core/clip-transfer.mjs';
import {actionChains,resolveActorClip,sourceTrimPlan,trimActionSource,shiftActionKeys} from './core/action-retiming.mjs';
import {createAnimationLibrary,findDecodedAnimation,assertCompatibleSkeleton} from './animation-library.mjs';
import {deleteCut,createBlankCut,numberCuts,moveCut,cutNameAt} from './core/cut-edit.mjs';
import {assignActorModels,modelTarget} from './core/model-binding.mjs';
import {renderNativeDofPanel} from './native-dof-panel.mjs';
import {CGMotionImporter} from './cg-motion-importer.mjs';
import {setCameraRotation,eulerFromQuaternionContinuous,quaternionFromEuler} from './core/rotation-curves.mjs';
import {audioPreviewRequest,audioPreviewKey,cachedAudioPreview} from './core/audio-preview.mjs';
import {CameraPathEditor} from './camera-path-editor.mjs';
import {translateCameraPath} from './core/camera-path-edit.mjs';
import {CameraAssistants} from './camera-assistants.mjs';
import {initWorkspaceLayout} from './workspace-layout.mjs';
import {newProject,validateProject,History,addActor,removeActor,cloneCut,serializeProject} from './core/project.mjs';
import {evaluateCamera,interpolateKeys,setKey,cueCrossings,clamp,pasteCue} from './core/evaluate.mjs';
import {CurveEditor} from './curve-editor.mjs';
import {resizeTimelineClip,setCutDuration,moveBaseLane} from './core/timeline.mjs';
import {generateRangeKeys,shiftActorTransform} from './core/batch-keys.mjs';
import {canonicalBone,gamePosition} from './core/kinematics.mjs';
import {Viewport} from './viewport.mjs';
import {Quaternion,Euler} from 'three';
const $=id=>document.getElementById(id),el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e};
let history=new History(newProject()),cutId=history.value.cuts[0].id,frame=0,selected={kind:'camera'},playing=false,loop=true,dirty=false,lastTick=0,fraction=0,assetLibrary=[];const view=new Viewport($('viewport'));const p=()=>history.value,cut=()=>p().cuts.find(c=>c.id===cutId)||p().cuts[0];
const sceneTransform=new SceneTransformPanel({project:p,cut,frame:()=>frame,view,edit,status:message=>status(message),commit:cuts=>{history.edit(p=>{p.cuts=cuts});dirty=true;void window.cg.dirty?.(true);render()},free:()=>{view.setFree(true);$('cameraView').classList.remove('active');$('freeView').classList.add('active')},stop:()=>{playing=false},closePath:()=>{if(!pathEditor.panel.hidden)pathEditor.close()}});
let timelineSelections=[],selectionAnchor=selected,selectionCut=cutId;
let cueClipboard=null,cameraFields=[],timeRange=null,cutting=false;
function timelineSelection(){const next=structuredClone(selected);if(next.kind==='actor'&&!next.clipId){const b=actorBinding(p(),next.id);if(b)next.clipId=b.id||'primary'}return next}

function selectedTimelineClips(){return timelineSelections.length?structuredClone(timelineSelections):selected.kind==='none'?[]:[timelineSelection()]}
function resetTimelineSelection(){timelineSelections=[];selectionAnchor=selected;selectionCut=cutId}
function selectTimelineClip(target,event,choose){
 const previous=selectedTimelineClips(),next=target.kind==='subtitle'||previous.some(x=>x.kind==='subtitle')?[target]:clickTimelineSelection(previous,target,event||{});
 if(!event?.ctrlKey||target.kind==='subtitle')choose();
 selected=next.at(-1)||{kind:'none'};timelineSelections=next;selectionAnchor=selected;selectionCut=cutId;
 view.select(selected.kind==='actor'?selected.id:null);curveEditor.reset();render();
}

function actorBinding(project,id,clipId=selected.clipId){const root=project.cuts.find(c=>c.id===cutId)?.actors[id];if(!root)return null;if(clipId==='primary')return root;return clipId?[root,...(root.clips||[])].find(b=>b.id===clipId)||root:resolveActorClip(root,frame)}
function ensureActorBinding(project,id,assetId){let binding=actorBinding(project,id);if(!binding){binding={assetId,start:0,end:project.cuts.find(c=>c.id===cutId).duration,sourceStart:0,speed:1,loop:false,offset:[0,0,0],rotation:[0,0,0,1],visible:true,keys:{}};project.cuts.find(c=>c.id===cutId).actors[id]=binding}return binding}
function liveCamera(project,property){
 const current=project.cuts.find(c=>c.id===cutId)||project.cuts[0];
 return cameraEditTarget(current,frame,property).camera;
}
function pathLocked(){return cut().camera.path?.enabled&&liveCamera(p())===cut().camera}
function cameraFor(project){const camera=(project.cuts.find(c=>c.id===cutId)||project.cuts[0]).camera;if(!selected.clipId)return camera;if(selected.kind==='focus')return camera.focusClips?.find(c=>c.id===selected.clipId)||camera;return camera.clips?.find(c=>c.id===selected.clipId)?.camera||camera}
function curveCut(){const c=cut();return {...c,camera:{...c.camera,...cameraFor(p())}}}
function shotLensPanel(box){
 renderNativeDofPanel(box,{getProject:p,getCut:cut,busy,status,error,edit:fn=>{
  edit(project=>{
   fn(project);
   const root=project.cuts.find(c=>c.id===cutId).camera;
   applyCutLens(root);
   prioritizePreview(root,root,'native');
  });
  view.dof=true;$('dof').classList.add('active');
  status(view.free?'已更新分镜原生景深。切回镜头视角查看效果。':'已切换为本分镜原生景深预览，导出时写入 GPARAM 和 MQB');
 }});
}
function editCurves(fn){
 let blurChanged=false;
 edit(project=>{
  const c=project.cuts.find(c=>c.id===cutId),base=c.camera,target=cameraFor(project),before=JSON.stringify(target.keys?.blur);
  c.camera=target;try{fn(project)}finally{c.camera=base}
  if(JSON.stringify(target.keys?.blur)!==before){prioritizePreview(base,target);blurChanged=true}
 });
 if(blurChanged){view.dof=true;$('dof').classList.add('active')}
}

const status=text=>$('status').textContent=text;
const curveEditor=new CurveEditor({getCut:curveCut,getFrame:()=>frame,getActorId:()=>selected.kind==='actor'?selected.id:null,getActorClipId:id=>selected.kind==='actor'&&selected.id===id?selected.clipId:null,getProject:p,edit:editCurves,status,setFrame:value=>{playing=false;frame=clamp(value,0,cut().duration);updateFrame()}});
const curveStyle=document.createElement('link');curveStyle.rel='stylesheet';curveStyle.href='curve.css';document.head.append(curveStyle);
const themeStyle=document.createElement('link');themeStyle.rel='stylesheet';themeStyle.href='capcut.css';document.head.append(themeStyle);
const layoutStyle=document.createElement('link');layoutStyle.rel='stylesheet';layoutStyle.href='layout.css';document.head.append(layoutStyle);
const navStyle=document.createElement('link');navStyle.rel='stylesheet';navStyle.href='navigation.css';document.head.append(navStyle);
const workspaceLayout=initWorkspaceLayout();
const detailStyle=document.createElement('link');detailStyle.rel='stylesheet';detailStyle.href='detailed-properties.css';document.head.append(detailStyle);
const timelineStyle=document.createElement('link');timelineStyle.rel='stylesheet';timelineStyle.href='timeline-view.css';document.head.append(timelineStyle);
const timelineView=createTimelineView({scroll:$('timelineScroll'),timeline:$('timeline'),ruler:$('ruler'),zoomInput:$('zoom'),onChange:()=>{refreshTimelineGeometry();updateFrame()}});
const cueTrackUI=createCueTrackUI({getCut:cut,edit,onCreate:addEvent,onChange:render});
const cueTrackStyle=document.createElement('link');cueTrackStyle.rel='stylesheet';cueTrackStyle.href='cue-tracks.css';document.head.append(cueTrackStyle);
cueTrackUI.installToolbar($('addSound').parentElement);
const marqueeStyle=document.createElement('link');marqueeStyle.rel='stylesheet';marqueeStyle.href='timeline-marquee.css';document.head.append(marqueeStyle);
const timelineMarquee=createTimelineMarquee({scroll:$('timelineScroll'),tracks:$('tracks'),getPixelsPerFrame:()=>timelineView.pixelsPerFrame,getLabelWidth:()=>timelineView.labelWidth,getSelection:selectedTimelineClips,setSelection:next=>{timelineSelections=next;selected=next.at(-1)||{kind:'none'};selectionAnchor=selected;selectionCut=cutId;view.select(selected.kind==='actor'?selected.id:null);curveEditor.reset();render()}});

const assistantStyle=document.createElement('link');assistantStyle.rel='stylesheet';assistantStyle.href='camera-assistants.css';document.head.append(assistantStyle);
const cameraAssistants=new CameraAssistants({project:p,cut,frame:()=>frame,selectedActor:()=>selected.kind==='actor'?selected.id:null,range:()=>timeRange?.cutId===cutId?timeRange:null,aspect:()=>view.camera.aspect||16/9,edit:editCurves,status,modal,closeModal:()=>$('modal').close(),cameraView:()=>{selectCamera();$('cameraView').click()},freeView:()=>{selectCamera();$('freeView').click()},setFrame:value=>{playing=false;frame=clamp(value,0,cut().duration);updateFrame()},enableDof:()=>{view.dof=true;$('dof').classList.add('active')},readView:()=>{const snapshot=view.record(),k=evaluateCamera(cut(),frame);return {position:snapshot.position,rotation:snapshot.rotation,focus:snapshot.focus,fovH:snapshot.fovH,blur:k.blur||0}}});

const motionImporter=new CGMotionImporter({project:p,cut,frame:()=>frame,selectedActor:()=>selected.kind==='actor'?selected.id:null,edit,status,modal,busy,prepare:()=>view.prepare(p()),selectActor:(id,clipId,at)=>{selected={kind:'actor',id,clipId};frame=at;view.select(id);render()}});
const pathStyle=document.createElement('link');pathStyle.rel='stylesheet';pathStyle.href='camera-path.css';document.head.append(pathStyle);
const pathEditor=new CameraPathEditor({project:p,cut:curveCut,frame:()=>frame,range:()=>timeRange?.cutId===cutId?timeRange:null,view,edit:editCurves,status,restoreSelection:()=>view.select(selected.kind==='actor'?selected.id:null),free:()=>{playing=false;selectCamera();$('freeView').click()},progress:()=>{$('curveProperty').value='pathProgress';$('curvePanel').hidden=false;curveEditor.reset();drawCurve()}});
for(const id of ['twoPoint'])$(id).addEventListener('click',()=>{if(!pathEditor.panel.hidden)pathEditor.close()},{capture:true});
view.onPathSelect=selection=>pathEditor.select(selection);view.onPathMove=(selection,position)=>{try{pathEditor.move(selection,position)}catch(e){status(e.message)}};
view.scene.background.set('#15171b');view.pathLine.material.color.set('#32d5c4');view.target.material.color.set('#32d5c4');
const gridColors=view.grid.geometry.getAttribute('color');for(let i=0;i<gridColors.count;i++)gridColors.setXYZ(i,.09,.09,.09);gridColors.needsUpdate=true;
const groundToggle=el('button','active','地面');groundToggle.id='showGround';groundToggle.title='显示或隐藏地面参考';groundToggle.setAttribute('aria-pressed','true');$('viewTools').append(groundToggle);groundToggle.onclick=()=>{const visible=groundToggle.getAttribute('aria-pressed')!=='true';groundToggle.setAttribute('aria-pressed',String(visible));groundToggle.classList.toggle('active',visible);if(view.ground)view.ground.visible=visible};
function modal(title){$('modalBody').classList.remove('mqb-panel');$('modal').style.width='';$('modalBody').replaceChildren(el('h2','',title));$('modal').showModal();return $('modalBody')}
const mqbStyle=document.createElement('link');mqbStyle.rel='stylesheet';mqbStyle.href='mqb-panel.css';document.head.append(mqbStyle);
const mqbPanel=new MqbPanel({project:p,cut,addEvent,modal,edit,status,afterEdit:()=>{frame=clamp(frame,0,cut().duration);if(timeRange?.cutId===cut().id){timeRange.start=Math.min(timeRange.start,cut().duration);timeRange.end=Math.min(timeRange.end,cut().duration)}curveEditor.reset();render()}});
const mqbButton=el('button','','MQB 信息');mqbButton.id='mqbInfo';mqbButton.onclick=()=>mqbPanel.open();$('export').before(mqbButton);
function error(e){playing=false;const b=modal('操作未完成');b.append(el('p','error',e.message||String(e)));status('操作未完成：'+(e.message||e))}
async function busy(text,fn){$('busyText').textContent=text;$('busy').hidden=false;playing=false;try{return await fn()}finally{$('busy').hidden=true}}
const guarded=fn=>async()=>{try{await fn()}catch(e){error(e)}};
import {refreshSoundDependencies} from './core/audio-preview.mjs';
function edit(fn,reload=false){const before=p();history.edit(draft=>{fn(draft);for(const c of draft.cuts)if(c.actorLights)c.actorLights=c.actorLights.filter(x=>c.actors[x.actorId]);checkLights(draft);refreshSoundDependencies(draft,before);restoreEditedBaseClips(before,draft)});dirty=true;void window.cg.dirty?.(true);render();studio.refresh(reload);if(reload)busy('更新三维场景',()=>view.prepare(p())).catch(error)}
function button(label,fn){const b=el('button','',label);b.onclick=guarded(fn);return b}
function field(parent,label,value,change,{type='number',step='.01',options,min,max}={}){const l=el('label','field',label),i=el(options?'select':'input');if(options){for(const o of options){const option=el('option','',o.label??o);option.value=o.value??o;i.append(option)}i.value=String(value??'')}else{i.type=type;i.value=value??'';i.step=step;if(min!==undefined)i.min=min;if(max!==undefined)i.max=max}i.onchange=()=>{try{change(options||type==='text'?i.value:Number(i.value))}catch(e){error(e)}};l.append(i);parent.append(l);const key={'水平视野角（度）':'fovH','景深预览强度 0–100':'blur'}[label];if(key&&parent===$('properties'))cameraFields.push({input:i,key});return i}
function xyz(parent,label,values,change){parent.append(el('div','hint',label));const row=el('div','row3');const inputs=values.map((v,i)=>field(row,['X','Y','Z'][i],Number(v.toFixed(5)),n=>{const next=inputs.map(input=>Number(input.value));next[i]=n;change(next)}));parent.append(row);const key={'当前帧相机位置（游戏坐标）':'position','当前帧相机旋转（度）':'angles','当前帧焦点（游戏坐标）':'focus'}[label];if(key&&parent===$('properties'))inputs.forEach((input,index)=>cameraFields.push({input,key,index}));return inputs}
function syncCameraFields(){cameraFields=cameraFields.filter(f=>f.input.isConnected);if(!['camera','focus'].includes(selected.kind))return;const k=evaluateCamera(cut(),frame);k.angles=cameraAngles(cut(),frame);for(const {input,key,index} of cameraFields){if(document.activeElement===input)continue;const value=index===undefined?k[key]:k[key][index];input.value=Number(value.toFixed(5))}}
async function copyEvent(){if(selected.kind==='subtitle'){status('可在右侧直接选择并复制字幕文字');return}if(selectedTimelineClips().some(x=>x.kind==='light'))throw Error('角色灯光依赖当前 GPARAM，暂不支持剪贴板移植');const items=selectedTimelineClips(),payload=items.length>1?copyTimelineGroup(p(),cutId,items):copyClip(p(),cutId,items[0]);cueClipboard=window.cg.clipboardWrite?await busy('收集镜头与声音文件依赖',()=>window.cg.clipboardWrite(payload)):payload;status('已复制'+({actor:'动作',camera:'镜头',focus:'焦点',sound:'声音',fx:'特效'}[payload.kind]||'词条')+'，包含依赖资源')}
function finishClipDeletion(result){selected=result.selection||{kind:'none'};resetTimelineSelection();playing=false;curveEditor.reset();view.select(selected.kind==='actor'?selected.id:null);render();status('已删除词条；可用 Ctrl+Z 撤销')}
function deleteSelectedClip(){if(cutting)return;if(selected.kind==='subtitle')return captions.remove(selected.id);let result={};const items=selectedTimelineClips();edit(project=>{
 const c=project.cuts.find(z=>z.id===cutId),others=items.filter(x=>x.kind!=='light')
 if(c.actorLights)c.actorLights=c.actorLights.filter(x=>!items.some(t=>t.kind==='light'&&t.id===x.id))
 if(others.length)result=deleteTimelineGroup(project,cutId,others,{frame})
 });finishClipDeletion(result)}
async function cutSelectedClip(){if(selected.kind==='subtitle'){status('请拖动字幕或使用右侧文字编辑');return}if(selectedTimelineClips().some(x=>x.kind==='light'))throw Error('角色灯光暂不支持剪切，可分段或拖动');if(cutting)return;const original=p(),originalCut=cutId,items=selectedTimelineClips(),selectedKey=JSON.stringify(items),at=frame;cutting=true;playing=false;
 try{const payload=items.length>1?copyTimelineGroup(original,originalCut,items):copyClip(original,originalCut,items[0]);cueClipboard=window.cg.clipboardWrite?await busy('收集镜头与声音文件依赖',()=>window.cg.clipboardWrite(payload)):payload;
 if(p()===original&&cutId===originalCut&&JSON.stringify(selectedTimelineClips())===selectedKey){let result;edit(draft=>{result=deleteTimelineGroup(draft,originalCut,items,{frame:at})});finishClipDeletion(result);status('已剪切词条，可在本工程或其他工程 Ctrl+V 粘贴；Ctrl+Z 撤销删除')}else status('词条已复制；工程或选区已变化，原词条予以保留')
 }finally{cutting=false}
}
async function pasteEvent(){const payload=window.cg.clipboardRead?await window.cg.clipboardRead():cueClipboard;if(!payload){status('剪贴板中没有 CG 词条');return}let result;edit(project=>{result=(payload.kind==='batch'?pasteTimelineGroup:pasteClip)(project,cutId,payload,{frame:Math.round(frame),targetActorId:['actor','batch'].includes(payload.kind)&&selected.kind==='actor'?selected.id:null})});const results=result.results||[result],selectionOf=r=>r.kind==='actor'?{kind:'actor',id:r.actorId,clipId:r.clipId}:r.kind==='event'?{kind:'event',id:r.id}:{kind:r.kind,clipId:r.clipId};selected=result.kind==='actor'?{kind:'actor',id:result.actorId,clipId:result.clipId}:result.kind==='event'?{kind:'event',id:result.id}:{kind:result.kind,clipId:result.clipId};if(result.kind==='batch')selected=selectionOf(results.at(-1));timelineSelections=results.map(selectionOf);selectionAnchor=selected;selectionCut=cutId;curveEditor.reset();await busy('载入移植的动作与模型',()=>view.prepare(p()));render();status('已粘贴到第 '+result.start+' 帧'+(payload.kind==='sound'||payload.kind==='fx'?'；保留原生资源 ID，请确保目标 mod 包含对应声库／特效':''))}
async function load(project){sceneTransform.cancel();numberCuts(project);validateProject(project);for(const c of project.cuts)ensureCueTracks(c);cameraAssistants.reset();pathEditor.reset();timeRange=null;curveEditor.reset();playing=false;history=new History(project);cutId=project.cuts[0].id;frame=0;selected={kind:'camera'};await busy('读取骨骼、动作与模型缓存',()=>view.prepare(project));studio.reset();dirty=false;void window.cg.dirty?.(false);render();status('已加载 '+project.name+' · '+project.actors.filter(a=>!a.helper).length+' 个角色 / '+project.cuts.length+' 个分镜');if(project.warnings?.length){const body=modal('原生 CG 导入兼容提示');body.append(el('div','hint','封包已打开。未解码轨道保留原始数据，但不能播放，不会用 A-pose 替代原动作。'),el('pre','',project.warnings.slice(0,30).join('\n')))}}
let draggedCut=null;
function bindCutDrag(button,shot,index){
 button.dataset.cutId=shot.id;button.draggable=true;
 button.title=(shot.note?shot.note+' · ':'')+'拖到其他分镜的上半部或下半部插入';
 if(shot.note)button.append(el('span','cutNote',shot.note));
 const clear=()=>{for(const node of $('cuts').children)delete node.dataset.insert};
 const after=e=>e.clientY>=button.getBoundingClientRect().top+button.offsetHeight/2;
 button.ondragstart=e=>{
  playing=false;draggedCut=shot.id;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',shot.name);
 };
 button.ondragover=e=>{
  if(!draggedCut)return;e.preventDefault();e.dataTransfer.dropEffect='move';clear();
  button.dataset.insert=after(e)?'after':'before';
 };
 button.ondragend=()=>{clear();draggedCut=null};
 button.ondrop=e=>{
  if(!draggedCut)return;e.preventDefault();
  const id=draggedCut,from=p().cuts.findIndex(c=>c.id===id),slot=index+Number(after(e)),to=slot-Number(from<slot);
  clear();draggedCut=null;if(from===to||from<0)return;
  sceneTransform.cancel();edit(project=>moveCut(project,id,to));
  $('cuts').children[to]?.scrollIntoView({block:'nearest'});
  status('分镜已移动至 '+cutNameAt(to)+'，编号已更新 · Ctrl+Z 撤销');
 };
}
function render(){sceneTransform.sync();if(selectionAnchor!==selected||selectionCut!==cutId)resetTimelineSelection();const project=p(),c=cut();for(const option of $('curveProperty').options)option.disabled=selected.kind==='focus'&&!!selected.clipId&&!['focus','blur'].includes(option.value);if($('curveProperty').selectedOptions[0]?.disabled){$('curveProperty').value='focus';curveEditor.reset()}$('projectName').textContent=project.name+(dirty?' *':'');$('fps').value=project.fps;$('cuts').replaceChildren();project.cuts.forEach((v,i)=>{const b=el('button','item'+(v.id===c.id?' active':''),`${String(i+1).padStart(2,'0')}　${v.name}`);b.append(el('small','',(v.duration/project.fps).toFixed(2)+'s'));b.onclick=()=>{sceneTransform.cancel();cutId=v.id;frame=0;playing=false;selected={kind:'camera'};timeRange=null;curveEditor.reset();view.select(null);render()};bindCutDrag(b,v,i);$('cuts').append(b)});$('actors').replaceChildren();for(const a of project.actors.filter(a=>!a.helper)){const b=el('button','item'+(selected.kind==='actor'&&selected.id===a.id?' active':''),'◇　'+a.label);b.title=a.resourceName;b.onclick=()=>{selected={kind:'actor',id:a.id};view.select(a.id);if($('curveActor'))$('curveActor').value=a.id;curveEditor.reset();render()};$('actors').append(b)}if(!project.actors.length)$('actors').append(el('div','empty','添加角色时，可选择任意角色的动画库。模型和骨架从导入文件读取。'));$('assets').replaceChildren();for(const a of Object.values(project.assets)){if(a.nativeSkeletonName?.startsWith('d'))continue;const d=el('div','assetItem',a.label||a.id);d.title=(a.source||'')+'\n'+(a.skeleton?.names.length||0)+' 根骨骼';d.onclick=()=>showAsset(a);$('assets').append(d)}timeline();inspector();studio.render();updateFrame()}
function updateFreeFov(){
 for(const id of ['observerFov','shotFov']){
  const input=$(id);
  input.parentElement.style.display=view.free?'':'none';
  if(view.free&&input!==document.activeElement)input.value=Number((id==='observerFov'?view.freeFovH:evaluateCamera(cut(),frame).fovH).toFixed(3));
 }
}
function updateFrame(){previewCaption();updateFreeFov();curveEditor.updatePlayhead?.();const c=cut();cameraAssistants.syncContext();pathEditor.syncContext();renderRange();if(document.activeElement!==$('cutDuration'))$('cutDuration').value=c.duration;for(const [id,target]of [['moveCamera','position'],['rotateCamera','rotation'],['moveFocus','focus']]){const active=view.free&&view.editTarget===target;$(id).disabled=!view.free||(target==='position'&&!!pathLocked());$(id).classList.toggle('active',active);$(id).setAttribute('aria-pressed',String(active))}for(const id of ['recordViewRotation','resetFreeRoll'])$(id).disabled=!view.free;if(document.activeElement!==$('flySpeed'))$('flySpeed').value=view.flySpeed||20;$('frame').removeAttribute('max');$('frameInfo').title='结束线外可编辑，播放和导出仅使用线内部分';$('frame').value=Math.round(frame);const sec=frame/p().fps;$('timecode').textContent=`${String(Math.floor(sec/60)).padStart(2,'0')}:${String(Math.floor(sec%60)).padStart(2,'0')}.${String(Math.round(sec%1*1000)).padStart(3,'0')}`;$('frameInfo').textContent=`${Math.round(frame)} / ${c.duration} 帧`;const r=$('ruler');if(r.clientWidth)$('playhead').style.left=timelineView.position(frame)+'px';$('play').textContent=playing?'Ⅱ':'▶';$('previewPlay').textContent=playing?'Ⅱ 暂停':'▶ 播放';studio.sync()}
function selectCamera(){selected={kind:'camera'};view.select(null);render()}
function cameraAngles(c,f){return cameraEditTarget(c,f).camera.keys?.rotationEuler?.length?interpolateKeys(cameraEditTarget(c,f).camera.keys.rotationEuler,f,[0,0,0]):eulerFromQuaternionContinuous(evaluateCamera(c,f).rotation)}
function cameraAnglesEdit(value){edit(project=>{const cam=liveCamera(project);cam.keys??={};cam.baseClipEnabled=true;setCameraRotation(cam,Math.round(frame),quaternionFromEuler(value),window.keyMode||'linear');if(cam.keys.rotationEuler?.length)cam.keys.rotationEuler=setKey(cam.keys.rotationEuler,Math.round(frame),value,window.keyMode||'linear')})}
function cameraEdit(key,value){if(key==='blur'){view.dof=true;$('dof').classList.add('active')}if(key==='position'&&pathLocked()){status('机位由三维路径驱动，请在路径运镜中编辑控制点，或先停用 / 烘焙路径。');return}edit(project=>{const camera=key==='blur'?cameraFor(project):key==='position'?editableShotPosition(project.cuts.find(c=>c.id===cutId),frame):liveCamera(project,key);if(key==='focus')camera.focusTarget=null;if(key==='blur')prioritizePreview(project.cuts.find(c=>c.id===cutId).camera,camera);camera.keys??={};camera[['focus','blur'].includes(key)?'baseFocusClipEnabled':'baseClipEnabled']=true;if(key==='rotation')setCameraRotation(camera,Math.round(frame),value,window.keyMode||'linear');else camera.keys[key]=setKey(camera.keys[key],Math.round(frame),value,window.keyMode||'linear')})}
function focusLight(id){
 selected={kind:'light',id};resetTimelineSelection();view.select(null);render();$('properties').scrollTop=0;$('inspector').scrollTop=0;document.querySelector('.clip.light.selected')?.scrollIntoView({block:'nearest',inline:'nearest'})
}
function newLight(owner){
 let id;edit(project=>{id=addLight(project,project.cuts.find(c=>c.id===cutId),owner,frame)});focusLight(id)
}
function divideLight(){
 let id;edit(project=>{id=splitLight(project.cuts.find(c=>c.id===cutId),selected.id,frame)});focusLight(id)
}
view.lightEdit=new LightPlacement(view,{p,cut,selected:()=>selected,frame:()=>frame,edit,guard:guarded,error,pause:()=>{playing=false},
 prepare(){playing=false;if(!pathEditor.panel.hidden)pathEditor.close();sceneTransform.cancel();sceneTransform.panel.hidden=true},
 seek(clip){playing=false;if(clip&&(frame<clip.start||frame>=clip.start+clip.duration))frame=clip.start
  selected=clip?{kind:'light',id:clip.id}:{kind:'camera'};resetTimelineSelection();render();view.update(p(),cut(),frame)}
})
$('exportGparam').onclick=guarded(async()=>{
 if(!p().nativeGparam&&!p().nativeDof)throw Error('请先在「环境与布光」或「景深设置」中读取 GPARAM')
 if(view.dragging)throw Error('请松开鼠标，完成当前调整后再导出')
 const result=await busy('正在单独导出 GPARAM 并核对封包引用',()=>window.cg.exportGparam(JSON.parse(serializeProject(p()))))
 if(!result)return
 const box=modal('GPARAM 已单独导出')
 box.append(el('p','',result.file),el('p','hint','包含整部 CG 的环境、景深和角色灯光。没有改动 CG 封包或游戏目录。'))
 if(result.bundle)box.append(el('p','hint','核对封包 '+result.bundle))
 box.append(el('p',result.warning?'error':'hint',result.warning?result.warning+'。请先完整导出 MQB / 封包并配套使用，避免引用错误。':'本次分配的参数编号与核对封包匹配。更改分镜或轨道结构后请完整导出。'))
})
$('addLight').onclick=guarded(()=>newLight(selected.kind==='actor'?selected.id:null))
function inspector(){
 if(selected.kind==='subtitle'){
  const s=cut().subtitles?.find(x=>subtitleId(x)===selected.id);
  if(s){$('selection').textContent='字幕 · '+s.start+' 至 '+(s.start+s.duration-1)+' 帧';captions.inspect($('properties'),s);return}
  selected={kind:'camera'};resetTimelineSelection()
 }
 if(selected.kind==='light'&&selectedTimelineClips().length===1){
  const x=cut().actorLights?.find(z=>z.id===selected.id)
  if(x){
   $('selection').textContent='角色灯光 · '+x.start+' 至 '+(x.start+x.duration-1)+' 帧'
   renderLight($('properties'),p(),cut(),x,{field,button,remove:deleteSelectedClip,split:divideLight,error,
    change:fn=>edit(project=>fn(project.cuts.find(c=>c.id===cutId).actorLights.find(z=>z.id===x.id)))})
   $('actorLightPanel').prepend(button('在自由视角布光',()=>{view.lightEdit.close();view.lightEdit.open()}));return
  }
  selected={kind:'camera'};resetTimelineSelection()
 }
 const selections=selectedTimelineClips();if(selections.length>1){const box=$('properties');box.replaceChildren(el('h3','','已选择 '+selections.length+' 个词条'));$('selection').textContent='选中：'+selections.length+' 个词条';
  box.append(el('div','hint','Shift 点击追加；Ctrl 点击取消该项；普通点击恢复单选。复制 / 剪切 / 粘贴保留组内相对时间。'));
  for(const selection of selections){let label=selection.kind==='light'?'角色灯光':selection.kind;if(selection.kind==='event'){const event=cut().events.find(e=>e.id===selection.id);label=(event?.kind==='sound'?'声音':'特效')+' · '+(event?.label||selection.id)}else if(selection.kind==='actor')label='动作 · '+p().actors.find(a=>a.id===selection.id)?.label;box.append(el('div','hint',label))}
  const offset=field(box,'整组偏移帧',0,value=>{edit(project=>{
 const others=selections.filter(x=>x.kind!=='light')
 if(others.length)shiftTimelineGroup(project,cutId,others,value)
 for(const t of project.cuts.find(c=>c.id===cutId).actorLights||[])if(selections.some(x=>x.kind==='light'&&x.id===t.id))t.start+=value
 });status('已将 '+selections.length+' 个词条平移 '+value+' 帧')},{step:'1'});offset.id='groupFrameOffset';
  box.append(button('复制所选词条',copyEvent),button('剪切所选词条',cutSelectedClip),button('删除所选词条',deleteSelectedClip));return;
 }
 baseInspector();if(selected.kind==='actor')opacityPanel($('properties'),{getProject:p,getCut:cut,actorId:selected.id,edit,status,preview:()=>view.update(p(),cut(),frame)});if(selected.kind==='actor')renderModelMasksPanel($('properties'),{getProject:p,getCut:cut,actorId:selected.id,edit,status});renderDetailedProperties($('properties'),{getProject:p,getCut:cut,getSelected:()=>selected,getFrame:()=>frame,edit,status,cameraEdit,cameraAngles:()=>cameraAngles(cut(),frame),cameraAnglesEdit,inspectAudio:(event,project)=>window.cg.run({command:'inspectAudio',id:event.resourceId,soundType:event.soundType,bankHint:event.soundBank,character:project.actors.find(a=>a.id===event.owner)?.resourceName,map:project.map})});
}
function baseInspector(){const box=$('properties'),c=curveCut();box.replaceChildren();$('selection').textContent='选中：'+selected.kind+(timelineSelections.length>1?' · '+timelineSelections.length+' 个词条':'');if(selected.kind==='actor'){const actor=p().actors.find(a=>a.id===selected.id),b=actorBinding(p(),selected.id);if(!actor){selectCamera();return}if(!b){box.append(el('h3','',actor.label),el('div','hint','本分镜没有该角色的动作词条；角色和动作资源仍然保留。'),button('为本分镜添加动作',()=>chooseAnimation(actor.id)));return}const asset=p().assets[b.assetId];box.append(el('h3','',actor.label),button('＋ 添加动作到当前帧',()=>addActionDialog(actor)),button('＋ 为此角色布光',()=>newLight(actor.id)),el('div','hint','拖动词条重叠即可混合。青色条显示过渡帧数，拖动两端调整长短。'));group(box,'动作接缝与分割');seamControls(box,actor.id,b);group(box,'整个片段变换');field(box,'实例名称',actor.label,v=>edit(p=>p.actors.find(a=>a.id===actor.id).label=v),{type:'text'});box.append(el('div','hint',actor.resourceName+' · '+asset.skeleton.names.length+' 根骨骼'));xyz(box,'整镜头位置偏移（米）',b.offset,v=>edit(p=>shiftActorTransform(actorBinding(p,actor.id),'offset',v)));const euler=new Euler().setFromQuaternion(new Quaternion(...b.rotation),'YXZ');xyz(box,'整体旋转（度）',[euler.x,euler.y,euler.z].map(x=>x*180/Math.PI),v=>edit(p=>shiftActorTransform(actorBinding(p,actor.id),'rotation',new Quaternion().setFromEuler(new Euler(...v.map(x=>x*Math.PI/180),'YXZ')).toArray())));field(box,'当前镜头可见',String(b.visible!==false),v=>edit(p=>actorBinding(p,actor.id).visible=v==='true'),{options:[{label:'可见',value:'true'},{label:'隐藏',value:'false'}]});group(box,'动作与变速',true);field(box,'动作速度',b.speed,v=>edit(p=>actorBinding(p,actor.id).speed=v),{min:0});field(box,'分镜起播帧 · 整段移动',b.start,v=>edit(project=>{
 const clip=actorBinding(project,actor.id),delta=v-clip.start;
 if(!Number.isSafeInteger(v)||v<0)throw Error('分镜起播帧必须是非负整数');
 shiftActionKeys(clip,delta);clip.start=v;clip.end+=delta;
}),{step:'1',min:0});field(box,'源动作起始帧',b.sourceStart,v=>edit(p=>{
 if(!Number.isFinite(v)||v<0||(!b.loop&&asset.animation?.frames&&v>=asset.animation.frames))throw Error('源动作起始帧超出动作范围');
 actorBinding(p,actor.id).sourceStart=v;
}),{step:'any',min:0});
 box.append(el('div','hint','拖左端裁掉或恢复开头，右端不动。拖中间移动整段，拖右端调整结尾。源动作起始帧可单独指定，不改变词条长度。'));field(box,'动作结束后',b.loop?'loop':b.hideAfter?'hide':'hold',v=>edit(p=>{const clip=actorBinding(p,actor.id);clip.loop=v==='loop';if(v==='hide')clip.hideAfter=true;else delete clip.hideAfter}),{options:[{label:'末帧保持',value:'hold'},{label:'循环播放',value:'loop'},{label:'角色消失（下一动作重新出现）',value:'hide'}]});box.append(button('编辑动作变速曲线',()=>{$('curveProperty').value='actionSpeed';$('curvePanel').hidden=false;if($('curveActor'))$('curveActor').value=actor.id;curveEditor.reset();drawCurve()}),button('清除动作变速曲线',()=>edit(project=>{delete actorBinding(project,actor.id).speedKeys})),button('更换选中动作',()=>chooseAnimation(actor.id)));group(box,'模型与贴地');box.append(button('为角色导入模型 / 部件',()=>importModels(actor.id)),button('按地面参考降低 / 抬高',()=>{const amount=view.snapHeight(actor.id);if(amount!==null)edit(p=>{const b=actorBinding(p,actor.id),value=[...b.offset];value[1]+=amount;shiftActorTransform(b,'offset',value)})}),el('div','hint','贴地按当前蒙皮包围盒最低点作整镜头偏移；不会修改骨架。倒地、衣摆或武器可能影响最低点，请结合地图手动检查。'));return}
 if(selected.kind==='event'){const e=c.events.find(e=>e.id===selected.id);if(!e){selectCamera();return}box.append(el('h3','',e.kind==='sound'?'声音事件':'特效事件'));const modify=(key,v)=>edit(p=>p.cuts.find(c=>c.id===cutId).events.find(x=>x.id===e.id)[key]=v);group(box,'资源与触发',true);field(box,'名称',e.label,v=>modify('label',v),{type:'text'});cueTrackUI.renderEventSelector(box,e);field(box,e.kind==='sound'?'声音 ID':'FXR ID',e.resourceId,v=>modify('resourceId',v),{step:'1',min:0});if(e.kind==='sound'){renderCueGain(box,e,v=>modify('gainDb',v));field(box,'声音类型',e.soundType,v=>modify('soundType',v),{step:'1',min:0,max:10});field(box,'声效库（试听搜索，如 c9904 / main）',e.soundBank||'',v=>modify('soundBank',v.trim()),{type:'text'});field(box,'试听波形序号（从 1 开始）',e.previewVariant||1,v=>modify('previewVariant',Math.max(1,Math.round(v))),{step:'1',min:1});box.append(el('div','hint','按 FEV 事件查找实际波形。声效库留空时自动搜索；波形试听不模拟完整混音与空间效果，序号不影响游戏内事件。'))}group(box,'时间与绑定',true);field(box,'起始帧',e.start,v=>modify('start',Math.max(0,Math.round(v))),{step:'1'});field(box,'持续帧',e.duration,v=>modify('duration',Math.max(1,Math.round(v))),{step:'1'});field(box,'绑定角色',e.owner||'',v=>modify('owner',v||null),{options:[{label:'世界 / 无角色',value:''},...p().actors.filter(a=>!a.helper&&c.actors[a.id]).map(a=>({label:a.label,value:a.id}))]});field(box,'挂点 ID · DummyPoly',e.dummy,v=>modify('dummy',v),{step:'1'});field(box,'槽位',e.slot,v=>modify('slot',v),{step:'1'});if(e.kind==='sound')box.append(button('试听声音 ID',()=>previewAudio(e)),button('选择 WAV 试听文件',async()=>{const file=await window.cg.pick({purpose:'previewAudioFile',filters:[{name:'WAV 音频',extensions:['wav']}]});if(file)modify('previewFile',file)}));else box.append(el('div','hint','FXR 词条导出为原生触发。当前视口显示触发时刻与挂点，不模拟完整游戏特效。'));box.append(button('复制词条',()=>{const payload=copyClip(p(),cutId,{kind:'event',id:e.id});edit(project=>pasteClip(project,cutId,payload,{frame:Math.round(e.start+3)}))}),button('删除词条',()=>{edit(p=>p.cuts.find(c=>c.id===cutId).events=p.cuts.find(c=>c.id===cutId).events.filter(x=>x.id!==e.id));selectCamera()}));return}
 if(selected.kind==='focus'&&selected.clipId){const focus=cameraFor(p()),k=evaluateCamera(cut(),frame);box.append(el('h3','','焦点片段'));xyz(box,'当前帧焦点（游戏坐标）',k.focus,v=>cameraEdit('focus',v));field(box,'景深预览强度 0–100',k.blur,v=>cameraEdit('blur',clamp(v,0,100)),{min:0,max:100});box.append(el('div','hint','焦点词条控制拉焦，原生景深参数应用于整个分镜。'));shotLensPanel(box);return}
 const k=evaluateCamera(cut(),frame);box.append(el('h3','',selected.kind==='focus'?'焦点与景深':c.note||c.name),button('景深设置',()=>revealPanel('nativeDofPanel')),button('环境与布光',()=>revealPanel('nativeGparamPanel')));group(box,'分镜与地图');if(/\.msb(?:\.dcx)?$/i.test(p().ground?.source||'')){const g=p().ground;box.append(el('div','hint',g.coordinateVersion?`地图灰模：${g.coordinateSpace==='map-local'?'游戏 / CG 本地坐标':'MSB 共享世界坐标'}；MapOffset 平移 [${g.mapOffset.position.join(', ')}]，旋转 ${g.mapOffset.rotationY}°。`:'当前地图灰模来自旧版，未记录 MapOffset；请重新导入应用坐标修正。'),button('重新导入当前地图灰模',()=>importMapDialog(g.source)))}field(box,'分镜编号 · 按顺序自动生成',c.name,()=>{},{type:'text'}).readOnly=true;field(box,'分镜名称 / 备注',c.note||'',v=>edit(p=>p.cuts.find(c=>c.id===cutId).note=v),{type:'text'});field(box,'分镜时长（帧）',c.duration,changeCutDuration,{step:'1',min:1});group(box,'相机变换',selected.kind!=='focus');xyz(box,'当前帧相机位置（游戏坐标）',k.position,v=>cameraEdit('position',v));xyz(box,'当前帧相机旋转（度）',cameraAngles(cut(),frame),cameraAnglesEdit);field(box,'水平视野角（度）',k.fovH,v=>cameraEdit('fovH',clamp(v,5,150)));group(box,'焦点与跟随',selected.kind==='focus');xyz(box,'当前帧焦点（游戏坐标）',k.focus,v=>cameraEdit('focus',v));field(box,'持续对焦角色',c.actors[k.focusTarget?.actorId]?k.focusTarget.actorId:'',v=>edit(p=>{const cam=liveCamera(p,"focus");cam.focusTarget=v?{actorId:v,boneIndex:0}:null}),{options:[{label:'使用导入 / 手动焦点曲线',value:''},...p().actors.filter(a=>!a.helper&&c.actors[a.id]).map(a=>({label:a.label,value:a.id}))]});if(k.focusTarget&&c.actors[k.focusTarget.actorId]){const actor=p().actors.find(a=>a.id===k.focusTarget.actorId),sk=p().assets[c.actors[actor.id].assetId].skeleton;field(box,'目标骨骼',k.focusTarget.boneIndex,v=>edit(p=>liveCamera(p,"focus").focusTarget.boneIndex=Number(v)),{options:sk.names.map((n,i)=>({label:n,value:i}))})}renderMotionFX(box,{cut:c,edit,frame:()=>frame,range:()=>timeRange,el,button,field,fps:p().fps});renderTransitionsPanel(box,{getProject:p,getCut:cut,edit,busy,status});shotLensPanel(box);renderNativeGparamPanel(box,{getProject:p,getCut:cut,edit,busy,status,error});group(box,'景深预览');field(box,'景深预览强度 0–100',k.blur,v=>cameraEdit('blur',clamp(v,0,100)),{min:0,max:100});box.append(el('div','hint','预览强度只影响编辑器；游戏内效果由原生景深参数与焦点轨道控制。'),button('使用原生参数预览',()=>{edit(project=>{const root=project.cuts.find(c=>c.id===cutId).camera;prioritizePreview(root,root,'native')});view.dof=true;$('dof').classList.add('active')}));group(box,'关键帧与整镜平移');field(box,'新关键帧默认插值',window.keyMode||'linear',v=>{window.keyMode=v},{options:[{label:'线性',value:'linear'},{label:'平滑',value:'smooth'},{label:'阶梯 / 保持',value:'hold'}]});box.append(button('记录当前观察视角',recordView),button('为整镜头平移相机',()=>shiftCameraDialog()),button('删除本帧相机 / 焦点关键帧',()=>edit(p=>{const keys=cameraFor(p).keys;for(const key of Object.keys(keys))keys[key]=keys[key].filter(k=>k.frame!==Math.round(frame))})),el('div','hint','修改位置、旋转、视野角或焦点会在当前帧记录关键帧。导入的原始采样曲线保持原样，直到你编辑相应参数。'))}
function refreshTimelineGeometry(){
 for(const row of cueTrackRows(cut(),{minimumFrames:11/timelineView.pixelsPerFrame})){const lane=[...$('tracks').querySelectorAll('.lane[data-cue-track-id]')].find(l=>l.dataset.cueTrackId===row.id);if(!lane)continue;lane.style.height=(32+(row.laneCount-1)*28)+'px';const positions=new Map(row.events.map(({event,lane})=>[event.id,lane]));for(const clip of lane.querySelectorAll('.clip[data-timeline-selection]')){const id=JSON.parse(clip.dataset.timelineSelection).id;clip.style.top=(5+(positions.get(id)||0)*28)+'px'}}
 for(const b of $('tracks').querySelectorAll('.clip[data-timeline-start]')){b.style.left=Number(b.dataset.timelineStart)*timelineView.pixelsPerFrame+'px';b.style.width=Number(b.dataset.timelineDuration)*timelineView.pixelsPerFrame+'px'}
 for(const lane of $('tracks').querySelectorAll('.lane'))if(lane.querySelector('.clip.actor'))layoutActions(lane);
 for(const d of $('tracks').querySelectorAll('.keyDiamond'))d.style.left=Number(d.dataset.previewFrame??d.dataset.frame)*timelineView.pixelsPerFrame+'px';
}
function timeline(){const scroll=$('timelineScroll'),scrollTop=scroll.scrollTop,scrollLeft=scroll.scrollLeft,c=cut(),tracks=$('tracks');tracks.replaceChildren();timelineView.sync(p(),c);const people=p().actors.filter(a=>!a.helper).map(actor=>({name:actor.label,kind:'actor',actor}));const rows=[{name:'相机',kind:'camera'},{name:'焦点',kind:'focus'},...people.filter(r=>c.actors[r.actor.id])];rows.push({name:'字幕',kind:'subtitle'},...lightRows(p(),c),...cueTrackRows(c,{minimumFrames:11/timelineView.pixelsPerFrame}),...people.filter(r=>!c.actors[r.actor.id]));
 for(const row of rows){const r=el('div','track'),title=el('div','trackTitle',row.name),lane=el('div','lane');r.append(title,lane);tracks.append(r);r.dataset.kind=row.kind;if(row.actor){r.dataset.actorId=row.actor.id;title.title=row.actor.resourceName}if((['camera','focus'].includes(row.kind)&&selected.kind===row.kind)||(row.actor&&selected.kind==='actor'&&selected.id===row.actor.id))title.classList.add('selected');title.onclick=()=>{selected=row.actor?{kind:'actor',id:row.actor.id}:{kind:row.kind==='focus'?'focus':'camera'};view.select(row.actor?.id);render()};
 if(row.kind==='subtitle'){
   lane.classList.add('subtitleLane');title.style.display='flex';title.style.alignItems='center';
   const add=button('＋ 字幕',captions.create);add.className='addCaption';add.onpointerdown=e=>e.stopPropagation();title.onclick=null;title.append(add);
   for(const s of c.subtitles||[]){
    const id=subtitleId(s);
    makeClip(lane,s.text,'subtitle',s.start,s.duration,()=>{playing=false;frame=cut().subtitles.find(x=>subtitleId(x)===id).start},
     (start,duration)=>captions.modify(id,{start,duration}),{kind:'subtitle',id});
    lane.lastElementChild.title=s.text
   }
 }else if(row.kind==='light'){
    title.onclick=()=>focusLight(row.lights[0].id);
    for(const clip of row.lights)makeClip(lane,clip.label||'角色灯光','light',clip.start,clip.duration,()=>{},(start,duration)=>edit(project=>{
     Object.assign(project.cuts.find(c=>c.id===cutId).actorLights.find(z=>z.id===clip.id),{start,duration})
    }),{kind:'light',id:clip.id})
 }else if(row.kind==='sound'||row.kind==='fx'){r.dataset.cueTrackId=row.id;lane.dataset.cueTrackId=row.id;lane.style.height=(32+(row.laneCount-1)*28)+'px';cueTrackUI.decorateTitle(title,row);for(const {event,lane:subLane} of row.events){makeClip(lane,event.label,row.kind,event.start,event.duration,()=>{cueTrackUI.activate(row.id);selected={kind:'event',id:event.id}},(start,duration)=>edit(p=>{const e=p.cuts.find(c=>c.id===cutId).events.find(e=>e.id===event.id);e.start=start;e.duration=duration}),{kind:'event',id:event.id});lane.lastElementChild.style.top=(5+subLane*28)+'px'}}
 else if(row.actor){const primary=c.actors[row.actor.id];for(const b of [primary,...(primary?.clips||[])].filter(Boolean)){const clipId=b.id||'primary';makeClip(lane,(p().assets[b.assetId].member?.split('\\').pop()||'动作片段')+' · ×'+b.speed+(b.speedKeys?.length?' 曲线':''),'actor',b.start,Math.max(1,b.end-b.start),()=>{selected={kind:'actor',id:row.actor.id,clipId};frame=clamp(frame,b.start,b.end);view.select(row.actor.id);curveEditor.reset();render()},(start,duration,edge,plan)=>edit(project=>{const root=project.cuts.find(c=>c.id===cutId).actors[row.actor.id],clip=clipId==='primary'?root:[root,...(root.clips||[])].find(x=>x.id===clipId);if(plan)trimActionSource(clip,plan);else{if(edge==='move')shiftActionKeys(clip,start-clip.start);clip.start=start;clip.end=start+duration}if(root.autoSeam)alignTrack(project,root)}),{kind:'actor',id:row.actor.id,clipId})}
 for(const clip of [primary,...(primary?.clips||[])].filter(Boolean)){
  const keys=new Set(['offset','rotation'].flatMap(k=>(clip.keys?.[k]||[]).map(pt=>pt.frame)))
  for(const f of keys){
   const d=el('span','keyDiamond actorKey')
   d.dataset.frame=f;d.title='角色变换 · 第 '+f+' 帧'
   d.style.left=f*timelineView.pixelsPerFrame+'px'
   lane.append(d)
  }
 }
 layoutActions(lane)}
 else{const span=c.camera[row.kind==='camera'?'baseCameraRange':'baseFocusRange']||{start:0,end:c.duration};if(c.camera[row.kind==='camera'?'baseClipEnabled':'baseFocusClipEnabled']!==false)makeClip(lane,row.kind==='camera'?(c.camera.path?.enabled?'路径机位 / 旋转 / 视野角':'位置 / 旋转 / 视野角'):'焦点路径 / 目标跟随',row.kind,span.start,span.end-span.start,()=>{selected={kind:row.kind};view.select(null);curveEditor.reset();render()},(start,duration,edge)=>edit(project=>moveBaseLane(project.cuts.find(c=>c.id===cutId),row.kind,start,duration,edge)),{kind:row.kind});
 const clips=row.kind==='camera'?c.camera.clips:c.camera.focusClips;for(const clip of clips||[])makeClip(lane,(clip.split?'已分割':'已粘贴')+(row.kind==='camera'?'镜头':'焦点'),row.kind,clip.start,clip.end-clip.start,()=>{selected={kind:row.kind,clipId:clip.id};frame=clamp(frame,clip.start,clip.end);curveEditor.reset();render()},(start,duration,edge)=>edit(project=>{const cam=project.cuts.find(c=>c.id===cutId).camera,entry=cam[row.kind==='camera'?'clips':'focusClips'].find(x=>x.id===clip.id);resizeShotEntry(entry,start,duration,edge)}),{kind:row.kind,clipId:clip.id});
 const active=selected.kind===row.kind?cameraFor(p()):c.camera,keys=row.kind==='camera'&&active.path?.enabled?active.path.progress:active.keys?.[row.kind==='camera'?'position':'focus']||[];for(const k of keys.filter((_,i)=>i%Math.max(1,Math.floor(keys.length/40))===0)){const d=el('span','keyDiamond');d.style.left=k.frame*timelineView.pixelsPerFrame+'px';lane.append(d);attachTimelineDiamond(d,lane,k.frame,row.kind==='camera'&&active.path?.enabled?'pathProgress':row.kind==='camera'?'position':'focus')}}
 }scroll.scrollTop=scrollTop;scroll.scrollLeft=scrollLeft;drawCurve()}
function attachTimelineDiamond(diamond,lane,keyFrame,property){
 diamond.dataset.frame=keyFrame;diamond.dataset.property=property;
 diamond.title=`${keyFrame} 帧 · 拖动移动关键帧`;diamond.style.cursor='ew-resize';diamond.style.pointerEvents='auto';diamond.style.touchAction='none';
 diamond.onpointerdown=e=>{
  if(e.button!==0)return;e.preventDefault();e.stopPropagation();playing=false;
  if(curveEditor.property()!==property)$('curveProperty').value=property;
  curveEditor.ensure();
  if(!curveEditor.selection.has(keyFrame))curveEditor.selection=new Set([keyFrame]);
  curveEditor.active=keyFrame;drawCurve();
  const frames=[...curveEditor.selection],selection=new Set(frames),limit=cut().duration,startFrame=timelineView.frameAt(e.clientX);
  const diamonds=[...lane.querySelectorAll('.keyDiamond')];let delta=0,error=false;
  const preview=amount=>{for(const d of diamonds){const source=Number(d.dataset.frame);d.dataset.previewFrame=source+(selection.has(source)?amount:0);d.style.left=Number(d.dataset.previewFrame)*timelineView.pixelsPerFrame+'px'}};
  lane.setPointerCapture(e.pointerId);
  lane.onpointermove=v=>{delta=Math.round(timelineView.frameAt(v.clientX)-startFrame);try{const result=curveEditor.translation(delta);delta=result.frameDelta;error=false;preview(delta)}catch{error=true;preview(0)}};
  const cleanup=()=>{lane.onpointermove=null;lane.onpointerup=null;lane.onpointercancel=null;if(lane.hasPointerCapture(e.pointerId))lane.releasePointerCapture(e.pointerId)};
  lane.onpointerup=v=>{lane.onpointermove(v);cleanup();preview(0);if(delta!==0||error)curveEditor.moveFrames(delta)};
  lane.onpointercancel=()=>{cleanup();preview(0)};
 };
}
function layoutActions(lane){
 const rows=[],clips=[...lane.querySelectorAll('.clip.actor')].map(b=>({b,splitGroup:b.dataset.splitGroup,start:+b.dataset.timelineStart,end:+b.dataset.timelineStart+ +b.dataset.timelineDuration})).sort((a,b)=>a.start-b.start);
 for(const n of lane.querySelectorAll('.blendBand'))n.remove();
 let until=0;
 if(!clips.length)return;
 for(const {parts,start,end} of actionChains({...clips[0],clips:clips.slice(1)})){
  let row=rows.findIndex(x=>x<=start);if(row<0)row=rows.length;
  rows[row]=end;
  for(const part of parts){
   part.b.style.top=(5+row*29)+'px';
   part.b.title=part.b.firstChild.textContent+' · '+part.start+'–'+part.end+' 帧';
  }
  const overlap=Math.min(end,until)-start;

  if(overlap>0){
   const label=(end<until?'淡入 / 淡回 ':'混合 ')+Number(overlap.toFixed(2))+' 帧';
   const band=el('span','blendBand',label);
   Object.assign(band.style,{left:start*timelineView.pixelsPerFrame+'px',width:overlap*timelineView.pixelsPerFrame+'px',top:(5+row*29)+'px'});
   for(const part of parts)if(part.start<until)part.b.title+=' · '+label;lane.append(band);
  }
  until=Math.max(until,end);
 }
 lane.style.height=(35+Math.max(0,rows.length-1)*29)+'px';
}
function makeClip(lane,label,kind,start,duration,originalChoose,commit,target){
 const choose=event=>selectTimelineClip(target,event,originalChoose),selectedFlag=selectedTimelineClips().some(s=>timelineSelectionKey(s)===timelineSelectionKey(target));
 const b=el('div','clip '+kind+(selectedFlag?' selected':''),label),limit=kind==='subtitle'?cut().duration:Number.MAX_SAFE_INTEGER;
 if(kind!=='subtitle')b.dataset.timelineSelection=JSON.stringify(target);
 if(kind==='actor')b.dataset.splitGroup=actorBinding(p(),target.id,target.clipId)?.splitGroup||'';
 const preview=next=>{b.classList.toggle('outsideShot',next.start>=cut().duration);b.dataset.timelineStart=next.start;b.dataset.timelineDuration=next.duration;b.style.left=next.start*timelineView.pixelsPerFrame+'px';b.style.width=next.duration*timelineView.pixelsPerFrame+'px';if(kind==='actor'&&b.isConnected)layoutActions(lane)};preview({start,duration:Math.min(duration,limit-start)});
 if(commit){
  const left=el('span','handle start'),right=el('span','handle end');left.title=kind==='actor'?'右拖裁掉动作开头，左拖恢复，末端固定':['camera','focus'].includes(kind)?'裁剪开头，保持末端和原曲线时间不变':'拖动起点';right.title='拖动终点';b.append(left,right);
  b.onpointerdown=e=>{
   if(e.button!==0)return;e.preventDefault();e.stopPropagation();playing=false;
   if(e.shiftKey||e.ctrlKey){choose(e);return}
   const startFrame=timelineView.frameAt(e.clientX),edge=e.target===left?'start':e.target===right?'end':'move';let next={start,duration};
   b.setPointerCapture(e.pointerId);
   const trim=kind==='actor'&&edge==='start'?actorBinding(p(),target.id,target.clipId):null;
   const previewDrag=v=>{
    const delta=timelineView.frameAt(v.clientX)-startFrame;
    if(trim){
     const plan=sourceTrimPlan(trim,delta,limit,p().assets[trim.assetId].animation,p().fps);
     next={start:plan.start,duration:plan.end-plan.start,plan};
     status('分镜起播 '+plan.start+' 帧 · 源动作起始 '+Number(plan.sourceStart.toFixed(3))+' 帧 · 时长 '+next.duration+' 帧');
    }else next=resizeTimelineClip(start,duration,delta,edge,limit);
    preview(next)
   };
   // Row packing can move the grabbed clip away from the pointer.
   const move=v=>{if(v.pointerId===e.pointerId)previewDrag(v)};
   const cleanup=()=>{window.removeEventListener('pointermove',move,true);window.removeEventListener('pointerup',finish,true);window.removeEventListener('pointercancel',cancel,true);window.removeEventListener('blur',cancel)};
   const finish=v=>{if(v.pointerId!==e.pointerId)return;move(v);cleanup();if(b.hasPointerCapture(v.pointerId))b.releasePointerCapture(v.pointerId);try{if(next.start!==start||next.duration!==duration)commit(next.start,next.duration,edge,next.plan);choose(v);if(kind==='actor'){frame=next.plan?next.start:clamp(frame,next.start,next.start+next.duration);updateFrame()}}catch(err){render();error(err)}};
   const cancel=()=>{cleanup();preview({start,duration})};
   window.addEventListener('pointerup',finish,true);window.addEventListener('pointercancel',cancel,true);window.addEventListener('blur',cancel);
   window.addEventListener('pointermove',move,true);
  };
 }else b.onclick=choose;lane.append(b);
}
function seekBy(x,lane=$('ruler')){const r=lane.getBoundingClientRect();playing=false;frame=Math.max(0,Math.round(timelineView.frameAt(x)));updateFrame()}
function changeCutDuration(value){const duration=Number(value);edit(project=>setCutDuration(project.cuts.find(c=>c.id===cutId),duration));frame=Math.min(frame,duration);if(timeRange?.cutId===cutId){timeRange.start=Math.min(timeRange.start,duration);timeRange.end=Math.min(timeRange.end,duration)}curveEditor.reset();updateFrame();drawCurve()}
function newCutDialog(){
 const body=modal('新增分镜'),mode=field(body,'创建方式','blank',()=>{},{options:[{value:'blank',label:'新建空白分镜'},{value:'copy',label:'复制当前分镜'}]}),name=field(body,'分镜备注（可选）','',()=>{},{type:'text'}),duration=field(body,'分镜帧数',cut().duration,()=>{},{step:'1',min:1});body.append(el('div','hint','插入编号 '+cutNameAt(p().cuts.indexOf(cut())+1)+'，后续分镜自动顺延'));mode.id='newCutMode';duration.id='newCutDuration';body.append(el('div','hint','空白分镜沿用前一镜的景深与环境设置；粘贴镜头默认沿用目标分镜的画面风格。'));
 body.append(el('p','','空白分镜保留工程资源库；添加动作后角色才会出现在该分镜中。'));
 const confirm=button('创建分镜',()=>{const frames=Number(duration.value);if(!Number.isSafeInteger(frames)||frames<1)throw Error('分镜帧数必须是正整数');edit(project=>{const c=mode.value==='copy'?cloneCut(project,cutId):createBlankCut(project,{afterCutId:cutId,duration:frames});c.note=name.value.trim()||c.note||'';numberCuts(project);setCutDuration(c,frames);cutId=c.id;frame=0});playing=false;selected={kind:'camera'};resetTimelineSelection();view.select(null);curveEditor.reset();$('modal').close();render()});confirm.id='confirmNewCut';body.append(confirm);
}
function selectCameraHandle(kind){if(!pathEditor.panel.hidden)pathEditor.close();if(kind==='position'&&pathLocked()){status('请使用路径运镜的空间控制点编辑机位。');return}playing=false;selected=cameraEditTarget(cut(),frame,kind).selection;view.selectCameraTarget(kind);render()}
function renderRange(){
 const c=cut(),range=timeRange?.cutId===c.id?timeRange:null,r=$('ruler'),overlay=$('timeRange');
 $('rangeReadout').textContent=range?`范围 ${range.start} — ${range.end} 帧`:'Shift 拖选时间范围';overlay.hidden=!range;$('rangeReadout').classList.toggle('hasRange',!!range);
 if(range){overlay.style.left=timelineView.position(range.start)+'px';overlay.style.width=((range.end-range.start)*timelineView.pixelsPerFrame)+'px'}
}
function rangeKeysDialog(){
 const c=cut(),range=timeRange?.cutId===c.id?timeRange:{start:Math.round(frame),end:c.duration},body=modal('批量生成关键帧');
 const actorId=selected.kind==='actor'?selected.id:null;
 const target=field(body,'生成目标',actorId||'',()=>{refreshChannels()},{options:[{label:'当前分镜 · 相机',value:''},...p().actors.filter(a=>c.actors[a.id]&&!a.helper).map(a=>({label:a.label+' · 整体变换',value:a.id}))]});target.id='batchTarget';
 const start=field(body,'开始帧',range.start,()=>{},{step:1,min:0,max:c.duration}),end=field(body,'结束帧（包含）',range.end,()=>{},{step:1,min:0,max:c.duration}),step=field(body,'采样间隔（帧）',1,()=>{},{step:1,min:1});
 start.id='batchStart';end.id='batchEnd';step.id='batchStep';
 const channel=field(body,'参数通道','all',()=>{},{options:['all']});channel.id='batchChannel';
 function refreshChannels(){const entries=target.value?[['all','全部整体变换'],['offset','整体位移'],['rotation','整体旋转']]:[['all','全部相机参数'],['position','相机位置'],['rotation','相机旋转'],['focus','焦点位置'],['fovH','水平视野角'],['blur','景深强度']];channel.replaceChildren(...entries.map(([value,label])=>{const o=el('option','',label);o.value=value;return o}))}refreshChannels();
 body.append(el('div','hint','按原曲线采样，保留已有关键帧和原来的时间；不修改骨骼。间隔 1 表示逐帧生成，支持一次撤销。'));
 const apply=button('生成关键帧',()=>{let result;edit(project=>{result=generateRangeKeys(project.cuts.find(v=>v.id===cutId),{start:Number(start.value),end:Number(end.value),step:Number(step.value),actorId:target.value||null,channels:channel.value==='all'?undefined:[channel.value]})});timeRange={cutId,start:Number(start.value),end:Number(end.value)};$('modal').close();render();status(`已采样 ${result.count} 帧 · ${result.channels.length} 个通道`)});apply.id='generateBatch';body.append(apply);
}
async function importMapDialog(existingPath=null){
 const path=existingPath||await window.cg.pick({purpose:'importGameMap',filters:[{name:'游戏地图 MSB',extensions:['dcx','msb']}]});if(!path)return;
 const body=modal('从游戏地图导入'),near=p().anchor.some(v=>Math.abs(v)>.001);
 body.append(el('div','hint',path));const scope=field(body,'导入范围',near?'near':'all',()=>{},{options:[{label:'整个地图（面数可能较多）',value:'all'},{label:'场景原点附近',value:'near'}]});scope.id='mapScope';
 let center=[...p().anchor];xyz(body,'区域中心（游戏世界坐标）',center,v=>center=v);const radius=field(body,'区域半径（米）',60,()=>{},{min:1,step:1});radius.id='mapRadius';const detail=field(body,'预览精度','0.2',()=>{},{options:[{label:'均衡 · 0.2 米网格',value:'0.2'},{label:'精细 · 0.05 米网格',value:'0.05'},{label:'轻量 · 0.5 米网格',value:'0.5'},{label:'原始模型（可能很大）',value:'0'}]});detail.id='mapDetail';
 const space=field(body,'地图坐标空间','map-local',()=>{},{options:[{label:'游戏 / CG 本地坐标（还原地图偏移）',value:'map-local'},{label:'MSB 共享世界坐标（兼容旧工程）',value:'msb-world'}]});space.id='mapCoordinateSpace';
 body.append(el('div','hint','读取可见模型，并应用 MSB 变换；游戏 / CG 本地模式会逆向还原 MapOffset 的平移和旋转。旧地图灰模需重新导入。坐标修正只作用于地图，不移动角色、骨骼或相机；不导入贴图和碰撞。网格精度会近似处理细小结构；原始模式不简化。优先读取所选地图所属 mod 的模型，缺失项会列出。'));
 const apply=button('提取并导入灰模',async()=>{const r=scope.value==='all'?null:Number(radius.value);if(r!==null&&(!Number.isFinite(r)||r<=0))throw Error('区域半径必须大于零');$('modal').close();const g=await busy('读取地图实例与模型，构建灰模',()=>window.cg.run({command:'importGameMap',path,center,radius:r,preview_cell:Number(detail.value),coordinate_space:space.value}));edit(project=>project.ground=g);await view.loadGround(g);view.frameGround(r===null?{bounds:g.suggestedViewBounds}:{center,radius:r});$('cameraView').classList.remove('active');$('freeView').classList.add('active');updateFrame();status(`地图灰模已导入 · ${g.coordinateSpace==='map-local'?'游戏 / CG 本地':'MSB 世界'}坐标 · ${g.vertices.toLocaleString()} 顶点 · 偏移旋转 ${g.mapOffset?.rotationY||0}°`);if(g.warnings?.length||g.diagnostics?.missing?.length){const box=modal('地图导入提示');box.append(el('pre','',(g.warnings||[]).join('\n')+'\n\n'+JSON.stringify(g.diagnostics||{},null,2)))}});apply.id='confirmMapImport';body.append(apply);
}
import {captionEditor,subtitleId,subtitleAt} from './captions.mjs';
function previewCaption(override){
 const out=$('cgSubtitle'),text=override??subtitleAt(cut(),frame);
 if(out.textContent!==text)out.textContent=text;
 out.hidden=!text;
}
const captions=captionEditor({
 getCut:cut,edit,render,field,button,el,current:()=>frame,fps:()=>p().fps,report:error,preview:previewCaption,
 pause:()=>{playing=false},seek:f=>{playing=false;frame=f;updateFrame()},
 select:s=>{selected=s?{kind:'subtitle',id:subtitleId(s)}:{kind:'camera'};if(s)frame=s.start;view.select(null);resetTimelineSelection();curveEditor.reset()}
});
$('addSubtitle').onclick=guarded(captions.create);
function addEvent(kind,targetId=cutId){
 const target=p().cuts.find(c=>c.id===targetId),here=targetId===cutId;
 const start=here?clamp(Math.round(frame),0,target.duration-1):0;
 const owner=here&&selected.kind==='actor'&&target.actors[selected.id]?selected.id:
  kind==='fx'?p().actors.find(a=>!a.helper&&target.actors[a.id])?.id||null:null;
 const id=crypto.randomUUID(),active=here?cueTrackUI.active(kind).id:null;
 edit(project=>{
  const c=project.cuts.find(c=>c.id===targetId);
  const trackId=active||ensureCueTracks(c).find(t=>t.kind===kind).id;
  ensureCueTracks(c);
  c.events.push({id,kind,trackId,label:kind==='sound'?'新音效':'新特效',owner,start,
   duration:Math.min(c.duration-start,kind==='sound'?1:15),soundType:1,resourceId:0,dummy:-1,slot:-1});
 });
 if(here){selected={kind:'event',id};render();$('properties').scrollTop=0}
 status('已在第 '+start+' 帧新建词条，请填写'+(kind==='sound'?'声音 ID 和类型':'FXR ID 和挂点'));
 return id;
}
const animationLibrary=createAnimationLibrary({inspect:path=>busy('扫描动画库与分包',()=>window.cg.run({command:'inspect',path})),pick:options=>window.cg.pick(options),settings:async()=>(await window.cg.run({command:'capabilities'})).settings});
function splitSelected(){if(selected.kind==='light'&&selectedTimelineClips().length===1)return divideLight();
 const items=selectedTimelineClips();
 if(items.length&&items.every(s=>s.kind==='camera'||s.kind==='focus')){
  playing=false;const at=Math.round(frame);let rights;
  edit(project=>{
   const c=project.cuts.find(c=>c.id===cutId);
   rights=items.map(item=>splitShotClip(c,item,at));
  });
  selected=rights.at(-1);frame=at;resetTimelineSelection();timelineSelections=rights;
  curveEditor.reset();render();status('已在第 '+at+' 帧分割 '+rights.length+' 个词条，保留原曲线');return;
 }
 if(selected.kind!=='actor'||items.length>1)throw Error('请选择单个动作，或镜头和焦点词条');
 playing=false;const at=Math.round(frame),id=selected.id;
 let right;
 edit(project=>{
  const track=project.cuts.find(c=>c.id===cutId).actors[id];
  right=splitAction(project,track,actorBinding(project,id),at);
 });
 selected={kind:'actor',id,clipId:right.id};frame=at;resetTimelineSelection();curveEditor.reset();render();
 status('动作已在第 '+at+' 帧分割，右段从源动作第 '+Number(right.sourceStart.toFixed(3))+' 帧继续');
}
function seamControls(box,id,b){
 const track=cut().actors[id],prev=previousAction(track,b);
 const split=button('在播放头分割 · S',splitSelected);split.id='splitAction';box.append(split);
 if(!track.clips?.length)return;
 const apply=mode=>edit(project=>{
  const root=project.cuts.find(c=>c.id===cutId).actors[id];
  if(mode==='all')alignTrack(project,root);
  else alignSeam(project,root,actorBinding(project,id),mode);
 });
 if(prev){
  const align=button('接缝对齐 · 位置和朝向',()=>apply('both'));align.id='alignSeam';
  box.append(align,button('只对齐位置',()=>apply('position')),button('只对齐朝向',()=>apply('yaw')));
 }
 box.append(button('一键对齐本角色全部接缝',()=>apply('all')));
 field(box,'拖动后自动对齐接缝',String(!!track.autoSeam),v=>edit(project=>{
  const root=project.cuts.find(c=>c.id===cutId).actors[id];root.autoSeam=v==='true';if(root.autoSeam)alignTrack(project,root)
 }),{options:[{value:'false',label:'关闭 · 保留手动摆放'},{value:'true',label:'开启 · 跟随上段末帧'}]});
 box.append(el('div','hint','按前一段末帧对齐所选动作首帧的根位置与水平朝向。支持撤销。'));
}
function addActionDialog(actor){
 playing=false;
 const body=modal('添加动作 · '+actor.label),at=Math.round(frame);
 body.append(el('p','hint','从第 '+at+' 帧开始，首帧对齐角色当前位置与朝向。超出分镜结束线的内容保留，仅播放和导出线内部分。'),
  button('从角色动画库添加',()=>chooseAnimation(actor.id,false,true)),
  button('从 CG 导入动作',()=>{$('modal').close();$('importCGMotion').click()}));
 const rig=p().assets[cut().actors[actor.id].assetId].skeleton;
 body.append(el('h3','','工程内兼容动作'));
 for(const asset of Object.values(p().assets)){
  if(!asset.animation||asset.previewUnavailable)continue;
  try{assertCompatibleSkeleton(rig,asset.skeleton)}catch{continue}
  const pick=button((asset.label||asset.member||asset.id)+' · '+asset.animation.frames+' 帧',()=>{
   let clip;edit(project=>{clip=addAction(project,cutId,actor.id,asset.id,at)});
   $('modal').close();selected={kind:'actor',id:actor.id,clipId:clip.id};frame=at;curveEditor.reset();view.select(actor.id);render();
  });pick.dataset.addAction=asset.id;body.append(pick);
 }
}
async function chooseAnimation(replaceActor=null,change=false,append=false){
 const actor=replaceActor?p().actors.find(a=>a.id===replaceActor):null,targetCutId=cutId;
 const opened=await animationLibrary.open({project:p(),actor,binding:replaceActor?actorBinding(p(),replaceActor):null,change});
 if(!opened)return;
 const {bank,info,error:scanError}=opened;
 if($('modal').open)$('modal').close();
 const body=modal(replaceActor?'选择本镜头动作':'选择角色与初始动作');
 body.append(el('div','hint',bank),button('更换动画库',()=>chooseAnimation(replaceActor,true,append)));
 if(scanError){body.append(el('p','error','无法读取动画库：'+scanError.message),el('div','hint','请点击“更换动画库”定位角色动画库。'));return}
 const search=el('input');search.placeholder='搜索 HKX 名称，例如 a000_000100';body.append(search);
 const list=el('div');list.id='clipsList';body.append(list);
 const draw=()=>{list.replaceChildren();for(const clip of info.clips.filter(c=>c.name.toLowerCase().includes(search.value.toLowerCase())).slice(0,250)){
  const b=button(clip.name,async()=>{
   const decoded=findDecodedAnimation(p(),clip,bank)||await busy('解码动作和骨架',()=>window.cg.run({command:'importActor',path:clip.archive||bank,member:clip.member}));
   let asset=decoded;
   if(replaceActor){
    const old=p().assets[actorBinding(p(),replaceActor)?.assetId||actor.assetId].skeleton;
    assertCompatibleSkeleton(old,asset.skeleton);
    // Never mutate a reused decoded asset belonging to another actor instance.
    asset={...asset,id:crypto.randomUUID(),meshes:p().assets[actor.assetId].meshes};
    if(append&&!asset.poseData&&asset.animation?.dataPath)asset.poseData=new Float32Array(new Uint8Array(await window.cg.read(asset.animation.dataPath)).slice().buffer);
    let added;
    edit(project=>{project.assets[asset.id]=asset;if(append){
     added=addAction(project,targetCutId,replaceActor,asset.id,Math.round(frame));
     project.actors.find(a=>a.id===replaceActor).animationBank=bank;return
    }let binding=actorBinding(project,replaceActor);if(!binding){binding={assetId:asset.id,start:0,end:project.cuts.find(c=>c.id===cutId).duration,sourceStart:0,speed:1,loop:false,offset:[0,0,0],rotation:[0,0,0,1],visible:true,keys:{}};project.cuts.find(c=>c.id===cutId).actors[replaceActor]=binding}binding.assetId=asset.id;project.actors.find(a=>a.id===replaceActor).animationBank=bank});if(added){selected={kind:'actor',id:replaceActor,clipId:added.id};frame=added.start;curveEditor.reset()}
   }else edit(project=>{project.assets[asset.id]=asset;const a=addActor(project,asset.id,asset.character+'_0000');a.animationBank=bank;selected={kind:'actor',id:a.id}});
   $('modal').close();await busy('建立角色预览',()=>view.prepare(p()));render();
  });b.append(el('small','',clip.archive?.split(/[\\/]/).pop()||''));list.append(b);
 }if(!list.children.length)list.append(el('div','empty','没有匹配的动作；请检查是否选择了完整角色动画库。'))};
 search.oninput=draw;draw();
}
const newProjectWindow=button('新工程窗口',async()=>{if(!window.cg.newWindow)throw Error('当前运行程序尚未更新多窗口接口');await window.cg.newWindow()});newProjectWindow.id='newProjectWindow';$('open').parentElement.append(newProjectWindow);
function deleteCurrentCut(){
 let next;
 playing=false;
 edit(project=>{next=deleteCut(project,cutId,{selectedCutId:cutId,frame})});
 cutId=next.cutId;frame=next.frame;selected={kind:'camera'};timeRange=null;
 curveEditor.reset();cameraAssistants.reset();pathEditor.reset();view.select(null);render();
 status('已删除分镜；可通过撤销恢复');
}
const deleteCutButton=button('−',deleteCurrentCut);deleteCutButton.id='deleteCut';deleteCutButton.title='删除当前分镜（可撤销；至少保留一个分镜）';$('newCut').after(deleteCutButton);

async function importModels(id){if(!id){const actors=p().actors.filter(a=>!a.helper);if(!actors.length)throw Error('请先添加角色实例');const body=modal('选择模型所属角色');body.append(el('p','','本次导入只替换所选实例的预览模型。'));for(const a of actors){const b=button(a.label+' · '+a.resourceName,async()=>{$('modal').close();await importModels(a.id)});b.dataset.modelActor=a.id;body.append(b)}return}const actor=p().actors.find(a=>a.id===id);if(!actor)throw Error('先选择一个角色');status('为 '+actor.label+'（'+actor.resourceName+'）导入模型');const files=await window.cg.pick({purpose:'importModel',multiple:true,filters:[{name:'角色 / 装备模型',extensions:['dcx','flver']}]});if(!files)return;const meshes=await busy('读取模型、蒙皮和挂点',()=>window.cg.run({command:'importModels',paths:files}));edit(p=>assignActorModels(p,id,meshes));await busy('上传模型到 GPU',()=>view.prepare(p()));render()}
function recordView(){if(pathLocked()){status('机位由三维路径驱动，请在路径运镜中插入自由机位，或先停用 / 烘焙路径。');return}const k=view.record();edit(p=>{const cam=editableShotPosition(p.cuts.find(c=>c.id===cutId),frame);cam.keys??={};cam.baseClipEnabled=true;for(const key of ['position','rotation','fovH']){if(key==='rotation')setCameraRotation(cam,Math.round(frame),k[key],window.keyMode||'linear');else cam.keys[key]=setKey(cam.keys[key],Math.round(frame),k[key],window.keyMode||'linear')}});status('已记录第 '+Math.round(frame)+' 帧相机参数')}
function shiftCameraDialog(){const box=modal('整镜头相机平移');let offset=[0,0,0];xyz(box,'同时平移所有相机位置关键帧',offset,v=>{offset=v});box.append(button('应用到整镜头',()=>{edit(p=>{const cam=cameraFor(p);translateCameraPath(cam,offset);cam.position=cam.position.map((v,i)=>v+offset[i]);for(const k of cam.keys.position||[])k.value=k.value.map((v,i)=>v+offset[i])});$('modal').close()}))}
function showAsset(a){const b=modal('资源详情');b.append(el('pre','',JSON.stringify({label:a.label,source:a.source,member:a.member,bones:a.skeleton?.names.length,frames:a.animation?.frames,fps:a.animation?.fps,meshes:a.meshes?.map(m=>({name:m.label,vertices:m.vertices,masks:m.groups.map(g=>g.mask)}))},null,2)))}
let cueContext;
const cueNodes=new Map();
function previewGain(id,db){
 for(const n of cueNodes.values())if(n.id===id)n.gain.gain.setTargetAtTime(10**(db/20),cueContext.currentTime,.008);
}
async function startCue(audio,event,finish){
 const close=()=>{
  const n=cueNodes.get(audio);
  if(n){n.source.disconnect();n.gain.disconnect();cueNodes.delete(audio)}
  audio.onended=audio.onerror=audio.onpause=null;finish();
 };
 audio.onended=audio.onerror=audio.onpause=close;
 try{
  cueContext??=new AudioContext();
  const source=cueContext.createMediaElementSource(audio),gain=cueContext.createGain();
  gain.gain.value=10**((event.gainDb??0)/20);source.connect(gain).connect(cueContext.destination);
  cueNodes.set(audio,{id:event.id,source,gain});
  if(cueContext.state==='suspended')await cueContext.resume();
  await audio.play();
 }catch(err){close();throw err}
}
function renderCueGain(box,e,commit){
 const wrap=el('section','cueGain'),line=el('label','','词条音量 (dB)'),num=el('input'),slider=el('input');
 num.type='number';slider.type='range';
 for(const input of [num,slider]){
  input.min='-60';input.max='24';input.step='0.1';input.value=e.gainDb??0;
  input.setAttribute('aria-label',input===num?'音量分贝':'音量滑块');
  input.oninput=()=>{
   if(input.value==='')return;
   const db=clamp(input.valueAsNumber,-60,24);
   (input===num?slider:num).value=db;previewGain(e.id,db);
  };
  input.onchange=()=>apply(input.value===''?0:input.valueAsNumber);
 }
 function apply(value){
  const db=Math.round(clamp(value,-60,24)*10)/10;
  num.value=slider.value=db;previewGain(e.id,db);if(db!==(e.gainDb??0))commit(db);
 }
 line.append(num,button('重置',()=>apply(0)));
 wrap.append(line,slider,el('div','hint','−60 至 +24 dB · 0 为原音量。单条试听、时间线和声库导出均生效。'));
 box.append(wrap);
}
async function previewAudio(event){const request=audioPreviewRequest(p(),cut(),event);const source=event.previewFile?{path:event.previewFile,notice:'本地 WAV 试听；游戏内仍使用声音类型和 ID。'}:await busy('读取 FEV 事件与声音库',()=>window.cg.run(request));status(source.notice||'正在试听');const bytes=await window.cg.read(source.path),url=URL.createObjectURL(new Blob([bytes],{type:'audio/wav'})),audio=new Audio(url);await startCue(audio,event,()=>URL.revokeObjectURL(url))}
function drawCurve(){curveEditor.render()}
view.onSelect=id=>{selected={kind:'actor',id};view.select(id);render()};view.onTransform=delta=>{if(selected.kind==='actor')edit(p=>{const b=actorBinding(p,selected.id);shiftActorTransform(b,'offset',b.offset.map((x,i)=>x+delta[i]))})};view.onWarning=status;view.onCameraSelect=selectCameraHandle;view.onCameraTransform=(property,position)=>{selected=cameraEditTarget(cut(),frame,property).selection;cameraEdit(property,position);status('已记录第 '+Math.round(frame)+' 帧'+(property==='position'?'相机位置':property==='rotation'?'相机旋转':'手动焦点（已关闭角色跟随对焦）'))};$('rotateCamera').onclick=()=>selectCameraHandle('rotation');$('adoptShotView').onclick=()=>{playing=false;$('freeView').click();view.adoptShotView();updateFrame()};$('resetFreeRoll').onclick=()=>view.resetFreeRoll();$('observerFov').oninput=e=>{const h=e.target.valueAsNumber;if(h>=5&&h<=150)view.setFreeFovH(h)};
$('observerFov').onchange=e=>{view.setFreeFovH(e.target.valueAsNumber);e.target.value=Number(view.freeFovH.toFixed(3))};
$('shotFov').onchange=e=>{const v=e.target.valueAsNumber;if(!Number.isFinite(v)){e.target.value=evaluateCamera(cut(),frame).fovH;return}playing=false;const h=clamp(v,5,150);e.target.value=h;cameraEdit('fovH',h)};
$('flySpeed').onchange=e=>{view.setFlySpeed(Number(e.target.value));e.target.value=view.flySpeed};$('recordViewRotation').onclick=()=>{if(!view.free)return;const q=view.record().rotation;cameraEdit('rotation',q);status('已记录当前自由视角的相机朝向；机位保持原位置。')};$('moveCamera').onclick=()=>selectCameraHandle('position');$('moveFocus').onclick=()=>selectCameraHandle('focus');$('cutDuration').onchange=e=>{try{changeCutDuration(Number(e.target.value))}catch(err){e.target.value=cut().duration;error(err)}};
$('new').onclick=guarded(async()=>{const body=modal('新建通用 CG 工程');let name='新建CG',cgId=11039999,map='m11_03';field(body,'工程名称',name,v=>name=v,{type:'text'});field(body,'CG ID',cgId,v=>cgId=v,{step:'1'});field(body,'地图',map,v=>map=v,{type:'text'});body.append(button('创建工程',async()=>{$('modal').close();await load(newProject({name,cgId,map}))}))});
$('open').onclick=guarded(async()=>{const x=await window.cg.load();if(x)await load(x)});$('importCG').onclick=guarded(async()=>{const file=await window.cg.pick({purpose:'importCG',filters:[{name:'CG 封包 / 场景 HKX',extensions:['dcx','hkx']}]});if(file)await load(await busy('导入原生分镜、角色与镜头',()=>window.cg.run({command:file.toLowerCase().endsWith('.hkx')?'importScene':'importBundle',path:file})))});$('importCGMotion').onclick=guarded(()=>motionImporter.open());$('addActor').onclick=guarded(()=>chooseAnimation());$('addModel').onclick=guarded(()=>importModels(modelTarget(p(),selected)));$('ground').onclick=guarded(async()=>{const file=await window.cg.pick({purpose:'importGround',filters:[{name:'地面灰模',extensions:['npz','obj']}]});if(!file)return;const g=await busy('读取地面灰模',()=>window.cg.run({command:'importGround',path:file}));edit(p=>p.ground=g);await view.loadGround(g);studio.refresh(true)});$('save').onclick=guarded(async()=>{const file=await window.cg.save(JSON.parse(serializeProject(p())));if(file){p().projectFile=file;dirty=false;render();status('已保存：'+file)}});$('undo').onclick=guarded(async()=>{sceneTransform.cancel();history.undo();selected={kind:'none'};resetTimelineSelection();cutId=cut().id;frame=clamp(frame,0,cut().duration);dirty=true;await view.prepare(p());render();studio.refresh(true)});$('redo').onclick=guarded(async()=>{sceneTransform.cancel();history.redo();selected={kind:'none'};resetTimelineSelection();cutId=cut().id;frame=clamp(frame,0,cut().duration);dirty=true;await view.prepare(p());render();studio.refresh(true)});$('settings').onclick=guarded(async()=>{const info=await window.cg.run({command:'capabilities'}),body=modal('工具路径与能力检查'),s={...info.settings};for(const key of ['gameDirectory','soundDirectories','soundLanguage','fevIndexer','python','pythonDeps','soulsDll','decoder','schemaTemplate','vgmstream'])field(body,key==='soundDirectories'?'声音目录（分号分隔，优先搜索）':key==='fevIndexer'?'FEV 解析器':key==='soundLanguage'?'声音语言（jaj 日语 / enu 英语）':({gameDirectory:'游戏安装目录',python:'Python 解释器',pythonDeps:'Python 依赖目录',soulsDll:'SoulsFormats 动态库',decoder:'动作解码器',schemaTemplate:'原生格式模板',vgmstream:'音频解码器 · vgmstream'}[key]||key),s[key]||'',v=>s[key]=v,{type:'text'});body.append(el('pre','',JSON.stringify(info.ready,null,2)),button('保存设置',async()=>{await window.cg.settings(s);for(const value of soundCache.values())Promise.resolve(value).then(url=>URL.revokeObjectURL(url),()=>{});soundCache.clear();$('modal').close();status('设置已保存；声音试听缓存已刷新')}))});$('export').onclick=guarded(async()=>{const result=await busy('烘焙场景并导出原生文件',()=>window.cg.export(JSON.parse(serializeProject(p()))));if(result){const b=modal('导出结果');b.append(el('pre','',JSON.stringify(result,null,2)))}});$('newCut').onclick=newCutDialog;$('batchKeys').onclick=rangeKeysDialog;$('importMap').onclick=guarded(importMapDialog);$('deleteActor').onclick=()=>{if(selected.kind!=='actor')return;edit(p=>removeActor(p,selected.id),true);selected={kind:'camera'};render()};$('play').onclick=()=>{if(!playing&&frame>=cut().duration)frame=0;playing=!playing;lastTick=performance.now();updateFrame()};$('prev').onclick=()=>{playing=false;frame=Math.max(0,Math.floor(frame)-1);updateFrame()};$('next').onclick=()=>{playing=false;frame=Math.floor(frame)+1;updateFrame()};$('frame').onchange=e=>{playing=false;frame=Math.max(0,Number(e.target.value)||0);updateFrame()};$('fps').onchange=e=>edit(p=>p.fps=clamp(Number(e.target.value),1,240));$('loop').onclick=()=>{loop=!loop;$('loop').classList.toggle('active',loop)};$('ruler').onpointerdown=e=>{if(e.button!==0)return;e.preventDefault();const ruler=$('ruler'),rangeMode=e.shiftKey,rect=ruler.getBoundingClientRect(),anchor=clamp(Math.round(timelineView.frameAt(e.clientX)),0,cut().duration);playing=false;const move=v=>{const at=clamp(Math.round(timelineView.frameAt(v.clientX)),0,cut().duration);if(rangeMode){timeRange={cutId,start:Math.min(anchor,at),end:Math.max(anchor,at)};renderRange()}else seekBy(v.clientX)};move(e);ruler.setPointerCapture(e.pointerId);ruler.onpointermove=move;ruler.onpointerup=v=>{move(v);ruler.onpointermove=null;ruler.onpointerup=null;ruler.onpointercancel=null};ruler.onpointercancel=()=>{ruler.onpointermove=null;ruler.onpointerup=null;ruler.onpointercancel=null}};$('addSound').onclick=()=>addEvent('sound');$('addFX').onclick=()=>addEvent('fx');$('splitTimeline').onclick=guarded(splitSelected);$('addKey').onclick=guarded(()=>recordSelection());$('cameraView').onclick=()=>{view.setFree(false);$('cameraView').classList.add('active');$('freeView').classList.remove('active');updateFrame()};$('freeView').onclick=()=>{view.setFree(true);$('cameraView').classList.remove('active');$('freeView').classList.add('active');updateFrame()};$('recordView').onclick=recordView;$('previewPlay').onclick=()=>$('play').click();$('showPath').onclick=()=>{$('showPath').classList.toggle('active',view.showPath=!view.showPath)};$('showBones').onclick=()=>{$('showBones').classList.toggle('active',view.showBones=!view.showBones)};$('dof').onclick=()=>{$('dof').classList.toggle('active',view.dof=!view.dof)};$('curveTab').onclick=()=>{$('curvePanel').hidden=!$('curvePanel').hidden;drawCurve()};$('closeModal').onclick=()=>$('modal').close();$('cancelJob').onclick=()=>window.cg.cancel();$('libraryTab').onclick=()=>{const b=modal('动作资源库');for(const a of Object.values(p().assets))b.append(button(a.label||a.id,()=>{if(selected.kind==='actor'){const sk=p().assets[actorBinding(p(),selected.id)?.assetId||p().actors.find(a=>a.id===selected.id).assetId].skeleton;if(sk.names.length!==a.skeleton.names.length||sk.names.some((n,i)=>canonicalBone(n)!==canonicalBone(a.skeleton.names[i])))throw Error('骨架不匹配');edit(p=>ensureActorBinding(p,selected.id,a.id).assetId=a.id);$('modal').close()}else showAsset(a)}))};
document.addEventListener('keydown',e=>{if(e.defaultPrevented||view.isFlying||!$('busy').hidden)return;if(['INPUT','SELECT','TEXTAREA'].includes(document.activeElement.tagName)||document.activeElement.isContentEditable||$('modal').open)return;const key=e.key.toLowerCase();if(e.code==='KeyS'&&!e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.shiftKey&&['actor','camera','focus','light'].includes(selected.kind)&&!e.repeat){e.preventDefault();void guarded(splitSelected)();return}if(e.key==='Delete'){if(document.activeElement.closest?.('#curvePanel'))return;e.preventDefault();void guarded(deleteSelectedClip)();return}if(e.ctrlKey&&key==='x'){if(document.activeElement.closest?.('#curvePanel'))return;e.preventDefault();void guarded(cutSelectedClip)();return}if(e.ctrlKey&&key==='c'){e.preventDefault();void guarded(copyEvent)()}if(e.ctrlKey&&key==='v'){e.preventDefault();void guarded(pasteEvent)()}if(e.code==='Space'){e.preventDefault();$('play').click()}if(e.ctrlKey&&key==='s'){e.preventDefault();$('save').click()}if(e.ctrlKey&&key==='z'){e.preventDefault();$('undo').click()}if(e.ctrlKey&&key==='y'){e.preventDefault();$('redo').click()}});
let lastInspectorFrame=-1,lastCurveFrame=-1;
function tick(now){requestAnimationFrame(tick);studio.mode();if(!view.origin)return;if(!playing)stopTimelineSounds();if(playing){const before=frame,dt=Math.min(.1,(now-lastTick)/1000);frame+=dt*p().fps;if(frame>=cut().duration){if(loop){stopTimelineSounds();frame=0}else{frame=cut().duration;playing=false}}for(const e of cueCrossings(cut(),before,frame)){if(e.kind==='sound')triggerSound(e).catch(err=>status(err.message));else if(e.kind==='fx')status('特效触发：'+e.resourceId+' / 挂点 '+e.dummy)}updateFrame()}if(frame!==lastInspectorFrame){syncCameraFields();lastInspectorFrame=frame}if(Math.round(frame)!==lastCurveFrame){drawCurve();lastCurveFrame=Math.round(frame)}lastTick=now;try{view.update(sceneTransform.project(),sceneTransform.project().cuts.find(c=>c.id===cut().id)||cut(),frame)}catch(e){status('预览错误：'+e.message)}}
const gameTransform=view.onTransform;view.onTransform=delta=>gameTransform(gamePosition(delta));
const soundCache=new Map(),activeSounds=new Map();
async function triggerSound(event,manual=false){const request=audioPreviewRequest(p(),cut(),event),key=event.previewFile||audioPreviewKey(request);const url=await cachedAudioPreview(soundCache,key,async()=>{const source=event.previewFile?{path:event.previewFile}:await window.cg.run(request);if(source.notice)status(source.notice);const bytes=await window.cg.read(source.path);return URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}))});if(!manual&&!playing)return;const audio=new Audio(url);activeSounds.set(audio,manual);await startCue(audio,event,()=>activeSounds.delete(audio))}
function stopTimelineSounds(){for(const[audio,manual]of activeSounds)if(!manual){audio.pause();activeSounds.delete(audio)}}
const previousPlay=$('play').onclick;$('play').onclick=()=>{previousPlay();if(playing&&frame===0)for(const e of cut().events.filter(e=>e.kind==='sound'&&e.start===0))triggerSound(e).catch(e=>status(e.message));if(!playing)stopTimelineSounds()};
$('sceneSettings').onclick=()=>{const body=modal('场景原点与地图');let anchor=[...p().anchor],map=p().map,cgId=p().cgId;field(body,'CG ID',cgId,v=>cgId=v,{step:'1'});field(body,'目标地图',map,v=>map=v,{type:'text'});xyz(body,'新世界原点（将人物、镜头与焦点整体平移）',anchor,v=>anchor=v);body.append(el('div','hint','保留角色相对位置和镜头构图。地图灰模仍位于真实世界位置，不随角色平移。'),button('应用场景位置',async()=>{edit(project=>{const delta=anchor.map((v,i)=>v-project.anchor[i]);project.anchor=anchor;project.map=map;project.cgId=cgId;for(const c of project.cuts){for(const b of Object.values(c.actors).flatMap(b=>[b,...(b.clips||[])])){b.offset=b.offset.map((v,i)=>v+delta[i]);for(const key of b.keys?.offset||[])key.value=key.value.map((v,i)=>v+delta[i])}for(const cam of [c.camera,...(c.camera.clips||[]).map(x=>x.camera),...(c.camera.focusClips||[])]){translateCameraPath(cam,delta);for(const key of ['position','focus']){if(cam[key])cam[key]=cam[key].map((v,i)=>v+delta[i]);for(const k of cam.keys?.[key]||[])k.value=k.value.map((v,i)=>v+delta[i])}}}});$('modal').close();await busy('更新场景世界坐标',()=>view.prepare(p()));render()}))};
function keySelections(){return selected.kind==='none'?[{kind:'camera'}]:selectedTimelineClips()}
function recordSelection(pose,items=keySelections()){
 playing=false
 const here=Math.round(frame)
 let action
 edit(project=>{action=writeSelectionKeys(project.cuts.find(c=>c.id===cutId),items,here,window.keyMode||'linear',pose)})
 status('已记录第 '+here+' 帧 · '+action+'关键帧')
}
function eraseActorKey(){
 playing=false
 const here=Math.round(frame)
 edit(project=>{
  const clip=actorClip(project.cuts.find(c=>c.id===cutId),selected,here)
  if(!clip)throw Error('请先选择动作片段')
  for(const name of ['offset','rotation'])if(clip.keys?.[name])clip.keys[name]=clip.keys[name].filter(k=>k.frame!==here)
 })
}
function showHelp(){
 const box=modal('快捷键与视口操作')
 for(const row of ['空格    播放或暂停','Ctrl + S    保存工程','Ctrl + Z / Y    撤销或重做','Ctrl + C / X / V    复制、剪切、粘贴片段','S    分割选中片段','Shift 拖动时间标尺    选择时间范围','Ctrl + 滚轮    缩放时间轴','自由观察    右键 + WASD 移动，Q / E 升降，Z / C 倾斜，R 恢复水平','左键环绕，中键平移，双击模型选择角色','分镜缩略图默认取镜头中点。相机图标可在本次会话指定封面。'])box.append(el('div','helpLine',row))
}
const studio=createStudioUI({project:p,cut,view,frame:()=>frame,selected:()=>selected,items:keySelections,
 paused:()=>playing||!$('busy').hidden||$('modal').open||!!sceneTransform.preview,
 status,reveal:revealPanel,help:showHelp,record:pose=>guarded(()=>recordSelection(pose))(),erase:guarded(eraseActorKey),
 both:guarded(()=>recordSelection(null,[{kind:'camera'},{kind:'focus'}])),
 clipActions:[['复制片段     Ctrl + C',guarded(copyEvent)],['剪切片段     Ctrl + X',guarded(cutSelectedClip)],['粘贴片段     Ctrl + V',guarded(pasteEvent)],['删除片段     Delete',guarded(deleteSelectedClip)]]})
window.addEventListener('error',e=>status('界面错误：'+e.message));render();requestAnimationFrame(tick);window.cg.run({command:'capabilities'}).then(()=>window.cg.example()).then(x=>load(x||p())).catch(error);
