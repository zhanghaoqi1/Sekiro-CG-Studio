import {applyCGMotion,cgRigCompatibility,cgMotionFrameSpan} from './core/cg-motion-import.mjs';

const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e};
/** Imports only a body motion; scanning never calls the project replacement loader. */
export class CGMotionImporter{
 constructor(ctx){this.ctx=ctx;this.serial=0}
 async open(){
  const ctx=this.ctx,targetCutId=ctx.cut().id,identity=ctx.project().id+':'+targetCutId,serial=++this.serial;
  const file=await window.cg.pick({purpose:'importCGMotion',filters:[{name:'原生 CG 封包 / 场景 HKX',extensions:['dcx','hkx']}]});if(!file)return;
  const catalog=await ctx.busy('扫描 CG 中的角色动作',()=>window.cg.run({command:'scanCGMotions',path:file}));
  const current=()=>serial===this.serial&&identity===ctx.project().id+':'+ctx.cut().id;
  if(!current())throw Error('工程或分镜已切换，请在目标分镜重新导入动作');
  const body=ctx.modal('从 CG 导入动作');body.classList.add('cgMotionDialog');
  const hint=node('p',file);hint.className='hint';body.append(hint);
  const field=(label,id,{options,value,type='number',min,max}={})=>{
   const wrap=node('label',label);wrap.className='field';const e=node(options?'select':'input');e.id=id;
   if(options)for(const [v,text,disabled]of options){const o=node('option',text);o.value=v;o.disabled=!!disabled;e.append(o)}
   else{e.type=type;e.step='1';if(min!==undefined)e.min=min;if(max!==undefined)e.max=max}
   if(value!==undefined)e.value=value;wrap.append(e);body.append(wrap);return e;
  };
  const clips=catalog.clips||[],cutNames=[...new Set(clips.map(c=>c.cutName))];
  if(!clips.length){body.append(node('p','源文件中没有可导入的角色动作。'));return}
  const sourceCut=field('源分镜','cgMotionCut',{options:cutNames.map(n=>[n,n])});
  const clip=field('源角色 / 动作','cgMotionClip',{options:[]});
  const info=node('p');info.className='hint';info.id='cgMotionInfo';body.append(info);
  const start=field('源开始帧（包含）','cgMotionSourceStart',{value:0,min:0});
  const end=field('源结束帧（包含）','cgMotionSourceEnd',{value:0,min:0});
  const actors=ctx.project().actors.filter(a=>!a.helper&&ctx.cut().actors[a.id]);
  const target=field('导入到','cgMotionTarget',{options:[['','作为源角色的新实例'],...actors.map(a=>[a.id,a.label])]});
  const append=field('保留现有动作，添加到同一轨道','cgMotionAppend',{type:'checkbox'});append.checked=true;
  const placement=field('位置处理','cgMotionPlacement',{options:[['align','对齐目标起点，保留动作内部位移'],['source','保留源 CG 的世界位置']]});
  const at=field('当前分镜起播帧','cgMotionAt',{value:Math.max(0,Math.round(ctx.frame())),min:0});
  const extend=field('动作超出时延长当前分镜','cgMotionExtend',{type:'checkbox'});extend.checked=false;
  const summary=node('p');summary.id='cgMotionSummary';summary.className='hint';body.append(summary);
  body.append(node('p','仅导入所选骨骼动作，保持源帧率。重叠处自动混合。取消保留会替换本分镜该角色的位置、旋转关键帧与动作区间；角色骨架、模型、其他分镜和镜头不变。新实例只在当前分镜出现。区间前后保持首尾姿态；不自动跨骨架重定向。'));
  const error=node('p');error.id='cgMotionError';error.className='error';error.setAttribute('role','alert');body.append(error);
  const apply=node('button','导入所选动作');apply.id='cgMotionApply';apply.className='primary';body.append(apply);
  const selected=()=>clips.find(c=>c.id===clip.value);
  const validate=()=>{
   const c=selected();if(!current())throw Error('目标分镜已切换，请重新打开导入窗口');
   if(!c||c.previewUnavailable)throw Error(c?.diagnostic||'该角色动作暂不能解码，请选择其他角色');
   const s=Number(start.value),e=Number(end.value),a=Number(at.value);
   if(!Number.isSafeInteger(s)||!Number.isSafeInteger(e)||s<0||s>e||e>=c.frames)throw Error('源帧区间必须是有效的整数帧（包含结束帧）');
   if(!Number.isSafeInteger(a)||a<0)throw Error('起播帧必须是非负整数');
   const targetSkeleton=target.value?ctx.project().assets[ctx.cut().actors[target.value]?.assetId]?.skeleton:null;
   if(target.value){const check=cgRigCompatibility(c.skeleton,targetSkeleton);if(!check.compatible)throw Error(check.reason)}
   return {c,s,e,a,targetSkeleton};
  };
  const refresh=()=>{
   append.disabled=!target.value;const c=selected();info.textContent=c?`${c.character||c.actorName} · ${c.bones} 根骨骼 · ${c.frames} 帧 · ${Number(c.fps).toFixed(3)} FPS`:'未选中动作';
   const warnings=[...(catalog.warnings||[]),...(c?.warnings||[])];if(c?.diagnostic)warnings.push(c.diagnostic);
   try{const {s,e,a}=validate(),duration=cgMotionFrameSpan(e-s,ctx.project().fps,c.fps);summary.textContent=`选中 ${e-s+1} 个源采样帧，约 ${((e-s)/c.fps).toFixed(3)} 秒；目标 ${a}–${a+duration} 帧。${target.value?(append.checked?'添加动作，重叠部分自动混合。':'将替换当前分镜的动作和摆放。'):'新实例对齐时以当前场景原点为起点；没有匹配模型时先显示骨架，可再通过“角色模型”导入。'}\n${warnings.join('\n')}`;error.textContent='';apply.disabled=false}catch(e){summary.textContent=warnings.join('\n');error.textContent=e.message;apply.disabled=true}
  };
  const chooseClip=()=>{const c=selected();start.value=0;end.value=Math.max(0,(c?.frames||1)-1);start.max=end.max=Math.max(0,(c?.frames||1)-1);refresh()};
  const chooseCut=()=>{
   clip.replaceChildren();for(const c of clips.filter(c=>c.cutName===sourceCut.value)){const o=node('option',`${c.actorName} · ${c.frames} 帧${c.previewUnavailable?' · 无法解码':''}`);o.value=c.id;clip.append(o)}
   const first=clips.find(c=>c.cutName===sourceCut.value&&!c.previewUnavailable);if(first)clip.value=first.id;chooseClip();
  };
  sourceCut.onchange=chooseCut;clip.onchange=chooseClip;
  for(const e of [start,end,target,placement,at,extend,append])e.oninput=e.onchange=refresh;
  const initialActor=ctx.selectedActor();if(actors.some(a=>a.id===initialActor))target.value=initialActor;
  chooseCut();
  if(target.value&&apply.disabled){target.value='';refresh()}
  apply.onclick=async()=>{
   try{
    const {c,s,e,a,targetSkeleton}=validate(),actorId=target.value||null,positionMode=placement.value,extendCut=extend.checked,keep=append.checked;apply.disabled=true;
    const asset=await ctx.busy('提取选中的 CG 动作',()=>window.cg.run({command:'extractCGMotion',token:catalog.token,clipId:c.id,start:s,end:e,...(targetSkeleton?{targetSkeleton}:{} )}));
    if(!current()||!body.isConnected||!document.getElementById('modal').open)throw Error('导入已取消或目标分镜已切换，动作没有加入工程');
    const bytes=await window.cg.read(asset.animation.dataPath),copy=new Uint8Array(bytes).slice();asset.poseData=new Float32Array(copy.buffer);
    if(!current()||!body.isConnected||!document.getElementById('modal').open)throw Error('导入已取消或目标分镜已切换，动作没有加入工程');
    let result;ctx.edit(p=>{result=applyCGMotion(p,targetCutId,asset,{targetActorId:actorId,startFrame:a,placement:positionMode,extendCut,append:keep})});
    document.getElementById('modal').close();await ctx.busy('建立动作预览',()=>ctx.prepare());ctx.selectActor(result.actorId,result.clipId,a);
    ctx.status(`已从 ${c.cutName} / ${c.actorName} 导入动作${result.extended?'，并延长当前分镜':''}${result.hasModel?'':'；可通过“角色模型”添加外观'}。支持一次撤销。`);
   }catch(e){error.textContent=e.message;ctx.status(e.message)}finally{if(body.isConnected)apply.disabled=false}
  };
 }
}
