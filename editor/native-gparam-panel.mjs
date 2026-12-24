import {renderFields} from './gparam-controls.mjs';
import {setNativeGparamValue,inheritNativeGparamGroup,validateNativeGparam} from './core/native-gparam.mjs';
const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e};
const labels={'SSAO ':'环境遮蔽 · 接触暗部','ShadowParam':'投影与阴影精度','Glow Filter ':'辉光滤镜','LightShaft':'光束与天空遮罩','Tone Map':'曝光 / 色调映射','Bloom':'泛光 Bloom','ColorGrading':'颜色分级 LUT','Fog':'雾','LightSet':'场景灯光','VolumetricFog':'体积雾'};
export function renderNativeGparamPanel(parent,{getProject,getCut,edit,busy,status,error}){
 const p=getProject(),cut=getCut(),source=p.nativeGparam,section=node('section');section.id='nativeGparamPanel';section.className='native-dof-panel';section.append(node('h3','环境参数 · 原生 GPARAM'));
 const change=fn=>{try{edit(p=>fn(p.cuts.find(c=>c.id===cut.id),p))}catch(e){error(e)}};
 const button=(id,text,fn)=>{const b=node('button',text);b.id=id;b.onclick=async()=>{try{await fn()}catch(e){error(e)}};return b};
 const load=async pick=>{const path=pick?await window.cg.pick({purpose:'nativeGparam',filters:[{name:'只狼 GPARAM',extensions:['dcx','gparam']}]}):undefined;if(pick&&!path)return;const project=getProject();const r=await busy('读取原生环境参数',()=>window.cg.run({command:'loadNativeGparam',project,path}));if(project.nativeGparam?.source.sha256!==r.data.source.sha256&&project.cuts.some(c=>c.actorLights?.length||Object.values(c.nativeGparam?.groups||{}).some(g=>g.mode==='override')))throw Error('请先处理已有角色灯光和分镜自定义设置，再替换 GPARAM 源');edit(p=>{p.nativeGparam=r.data;p.cuts.forEach((c,i)=>{const old=c.nativeGparam;c.nativeGparam=r.cuts[i];for(const[k,g]of Object.entries(old?.groups||{}))if(g.mode==='override'||(old&&project.nativeGparam?.source.sha256===r.data.source.sha256))c.nativeGparam.groups[k]=g;validateNativeGparam(c.nativeGparam,p.nativeGparam)})});status('已读取环境参数；按分镜随 MQB / GPARAM 导出')};
 section.append(button('nativeGparamLoad','读取 CG 原生配置',()=>load(false)),button('nativeGparamImport','从 GPARAM 读取',()=>load(true)));
 if(!source||!cut.nativeGparam){section.append(node('p','读取与 CG 配套的 GPARAM，设置当前分镜的曝光、泛光、雾与灯光。'));parent.append(section);return}
 section.append(node('p','源文件：'+source.source.name+' · 每镜独立。展开查看数值说明，悬停查看原名。源值按钮可单项还原。编号切换会覆盖本组。'));
 const guide=node('details');guide.append(node('summary','按画面问题找参数'))
 const tips=[['LightSet','人物面部太暗','只改一个人请用时间轴的「＋ 角色灯光」。调整场景灯光会影响整镜。'],['Tone Map','整体太黑或过曝','先检查自动曝光。固定曝光时，每次尝试增减 0.1。'],['Bloom','火光糊成一片','先提高泛光阈值，再降低泛光混合量。'],['Fog','远景抢眼','小幅增加雾不透明度，留意人物轮廓。'],['SSAO ','衣褶一片黑','减小接触阴影强度，检查面部和脚底。'],['ShadowParam','投影边缘太硬','检查阴影模糊次数，再调整半径。']]
 for(const [group,title,tip] of tips){
  if(!source.groups.some(x=>x.name===group))continue
  const b=node('button',title);b.onclick=()=>{const dest=[...section.querySelectorAll('details')].find(x=>x.dataset.gparamGroup===group);if(dest){dest.open=true;dest.scrollIntoView({block:'start'})}}
  guide.append(b,node('p',tip))
 }
 section.append(guide)
 for(const g of source.groups){const d=cut.nativeGparam.groups[g.key];if(!d)continue;const box=node('details');box.dataset.gparamGroup=g.name;const openKey='cg-native-gparam-open-'+g.key;box.open=sessionStorage.getItem(openKey)==='1';box.ontoggle=()=>sessionStorage.setItem(openKey,box.open?'1':'0');box.append(node('summary',(labels[g.name]||g.name)+' · '+(d.mode==='override'?'自定义':'继承')));
  box.append(node('p',d.seedOnly&&d.mode!=='override'?'继承外部库或无直接引用。以下为编辑起点，实际画面可能不同。修改后整镜使用当前 CG 库。':'源配置编号 '+d.profileId));
  const select=node('select');for(const profile of g.profiles){const o=node('option','以编号 '+profile.id+' 为基础');o.value=profile.id;select.append(o)}select.value=d.profileId;select.onchange=()=>change((c,p)=>{const cfg=c.nativeGparam.groups[g.key],profile=g.profiles.find(x=>x.id===Number(select.value));cfg.inheritedValues??=structuredClone(cfg.values);cfg.inheritedProfileId??=cfg.profileId;cfg.mode='override';cfg.profileId=profile.id;cfg.values=structuredClone(profile.values);validateNativeGparam(c.nativeGparam,p.nativeGparam)});box.append(select);
  renderFields(box,g,d,(f,value)=>change((c,p)=>{c.nativeGparam=setNativeGparamValue(c.nativeGparam,p.nativeGparam,g.key,f.key,value)}));
  box.append(button('nativeGparamRestore-'+g.selector,'恢复本组继承',()=>change(c=>{c.nativeGparam=inheritNativeGparamGroup(c.nativeGparam,g.key)})));section.append(box)
 }
 section.append(node('p','参数按整段分镜生效。颜色分级通过源文件中的 启用开关和调色表编号 控制，LUT 纹理由游戏资源提供。编辑器预览暂不模拟这些环境参数；请在游戏中验收导出效果。'));parent.append(section)
}
