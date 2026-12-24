import {describe} from './gparam-controls.mjs';
import {DOF_FIELDS,setNativeDofValue,inheritNativeDof,validateNativeDof} from './core/native-dof.mjs';
const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e};
export function renderNativeDofPanel(parent,{getProject,getCut,edit,busy,status,error}){
 const section=node('section');section.id='nativeDofPanel';section.className='native-dof-panel';section.append(node('h3','原生景深 · 整个分镜'));
 const p=getProject(),cut=getCut(),d=cut.camera.nativeDof,source=p.nativeDof;let advancedOpen=sessionStorage.getItem('cg-native-dof-advanced')==='1';
 const change=fn=>{try{edit(project=>fn(project.cuts.find(c=>c.id===cut.id),project))}catch(e){error(e)}};
 const button=(id,text,fn)=>{const b=node('button',text);b.id=id;b.onclick=async()=>{try{await fn()}catch(e){error(e)}};return b};
 const load=async fromFile=>{
  const path=fromFile?await window.cg.pick({purpose:'nativeDof',filters:[{name:'只狼 GPARAM',extensions:['dcx','gparam']}]}):undefined;if(fromFile&&!path)return;
  const project=getProject(),n=project.native;const request={native:n?{source:n.source,sourceHash:n.sourceHash,originalSource:n.originalSource,metadata:n.metadata}:undefined,cuts:project.cuts.map(c=>({nativeCutIndex:c.nativeCutIndex})),map:project.map,cgId:project.cgId};
  const r=await busy('读取原生景深参数',()=>window.cg.run({command:'loadNativeDof',project:request,path}));
  for(const c of project.cuts)if(c.camera.nativeDof?.mode==='override'&&!r.data.profiles.some(p=>p.id===c.camera.nativeDof.profileId))throw Error('新源配置缺少已有自定义分镜的源编号，请先恢复该分镜的继承设置');
  edit(p=>{p.nativeDof=r.data;for(let i=0;i<p.cuts.length;i++)if(p.cuts[i].camera.nativeDof?.mode!=='override')p.cuts[i].camera.nativeDof=r.cuts[i]});status('已读取原生景深，修改后的分镜会随 GPARAM 和 MQB 一起导出');
 };
 section.append(button('nativeDofLoad','读取 CG 原生配置',()=>load(false)),button('nativeDofImport','从 GPARAM 读取',()=>load(true)));
 if(!source||!d){section.append(node('p','尚未读取原生配置。可读取原版 CG 的同名 GPARAM，或手动选择文件。'));parent.append(section);return}
 section.append(button('nativeDofWeak','弱景深 · 保留拉焦',()=>change(c=>{
  let cfg=setNativeDofValue(c.camera.nativeDof,'Enable',true);
  for(const [key,value] of Object.entries({UseCameraFocus:true,'Lens F':32,'Av (絞り値)':4,'NearCoCMode Linear':false,'FarCoCMode Linear':false})){
   if(key in cfg.values)cfg=setNativeDofValue(cfg,key,value);
  }
  c.camera.nativeDof=cfg;
 })));
 section.append(node('p','弱景深预设开启相机跟焦，关闭近远景线性模式，使用 Lens F 32、Av 4。适用于过度虚化的移植镜头，可撤销。'));
 for(const warning of [...new Set([...(source.previewWarnings||[]),...(d.previewWarnings||[])])])section.append(node('p',warning));
 if(d.segments?.length)section.append(node('p','此镜头含分段景深配置，将随时间切换。修改本分镜参数会覆盖这些分段；恢复继承可还原。'));
 const info=node('p','源文件：'+source.source.name+' · 源编号 '+d.profileId+' · '+(d.mode==='override'?'当前分镜自定义':'继承原生设置'));info.className='hint';section.append(info);
 const select=(id,label,value,options,fn)=>{const l=node('label',label);l.className='field';const s=node('select');s.id=id;for(const[v,t]of options){const o=node('option',t);o.value=v;s.append(o)}s.value=value;s.onchange=()=>change((c,p)=>fn(c,p,s.value));l.append(s);section.append(l);return s};
 select('nativeDofMode','应用方式',d.mode,[['inherit','继承原生设置'],['override','当前分镜自定义']],(c,p,v)=>{if(v==='inherit')c.camera.nativeDof=inheritNativeDof(c.camera.nativeDof);else{const cfg=structuredClone(c.camera.nativeDof);cfg.inheritedValues??=structuredClone(cfg.values);cfg.inheritedProfileId??=cfg.profileId;cfg.mode='override';validateNativeDof(cfg);c.camera.nativeDof=cfg}});
 select('nativeDofProfile','以原生配置为基础',String(d.profileId),source.profiles.map(p=>[String(p.id),'编号 '+p.id]),(c,p,v)=>{const cfg=c.camera.nativeDof,profile=p.nativeDof.profiles.find(x=>x.id===Number(v));c.camera.nativeDof={...cfg,mode:'override',profileId:profile.id,values:structuredClone(profile.values),inheritedValues:structuredClone(cfg.inheritedValues||cfg.values),inheritedProfileId:cfg.inheritedProfileId??cfg.profileId}});
 const add=(target,key,label,type)=>{const [cn,tip]=describe(key),l=node('label',cn===key?label:cn),input=node('input');l.title=key;l.className='field';input.dataset.nativeDofKey=key;input.id='nativeDof-'+key.replace(/[^a-zA-Z0-9]/g,'_');const value=d.values[key];if(type==='bool'||typeof value==='boolean'){input.type='checkbox';input.style.width='auto';input.style.justifySelf='start';input.checked=value}else{input.type='number';input.step=source.fields.find(f=>f.name===key)?.type.startsWith('Int')?'1':key==='FilmSize(mm)'?'.001':'.01';input.value=value}input.onchange=()=>change(c=>{c.camera.nativeDof=setNativeDofValue(c.camera.nativeDof,key,input.type==='checkbox'?input.checked:Number(input.value));
 const v=c.camera.nativeDof.values;
 if(key==='FocusDist')v.UseCameraFocus=false;
 if(['NearEnd','NearStart','LinearCoCFactorNear'].includes(key)&&'NearCoCMode Linear' in v)v['NearCoCMode Linear']=true;
 if(['FarStart','FarEnd','LinearCoCFactorFar'].includes(key)&&'FarCoCMode Linear' in v)v['FarCoCMode Linear']=true;
 });l.append(input);const hint=node('small',tip);hint.className='gp-help';target.append(l,hint)};
 for(const[key,label,type]of DOF_FIELDS.slice(0,6))if(key in d.values)add(section,key,label,type);
 const advanced=node('details');advanced.id='nativeDofAdvanced';advanced.open=advancedOpen;advanced.ontoggle=()=>sessionStorage.setItem('cg-native-dof-advanced',advanced.open?'1':'0');advanced.append(node('summary','高级原生参数（保留游戏原始单位）'));
 const common=new Set(DOF_FIELDS.slice(0,6).map(f=>f[0]));for(const f of source.fields)if(!common.has(f.name)&&f.name in d.values)add(advanced,f.name,DOF_FIELDS.find(x=>x[0]===f.name)?.[1]||f.name,f.type.startsWith('Bool')?'bool':'number');section.append(advanced);
 section.append(button('nativeDofRestore','恢复本分镜继承设置',()=>change(c=>c.camera.nativeDof=inheritNativeDof(c.camera.nativeDof))));
 const hint=node('p','编辑参数会自动启用原生景深预览并统一本分镜内所有镜头。勾选相机焦点可使用拉焦轨道，关闭后使用固定 FocusDist。修改固定距离会关闭相机跟焦。修改前后景线性系数或边界会开启对应线性模式。预览近似模拟，原生参数随 GPARAM、MQB 一起导出。');hint.className='hint';section.append(hint);parent.append(section);
}
