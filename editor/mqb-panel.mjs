import {editMqbInfo,mqbName} from './core/mqb-edit.mjs';
import {setNativeOverride,CANONICAL_NATIVE_FIELDS} from './core/detailed-properties.mjs';
const node=(tag,text)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;return x};
export class MqbPanel{
 constructor(api){this.api=api;this.tab='project';this.resourceData=null;this.cutId=null;this.serial=0}
 open(){this.resourceData=null;this.body=this.api.modal('MQB 信息与编排');this.body.classList.add('mqb-panel');this.body.closest('dialog').style.width='1000px';this.cutId=this.api.cut().id;this.draw();this.readSource()}
 async readSource(){const serial=++this.serial,projectId=this.api.project().id,file=this.api.project().native?.metadata?.mqb;this.resourceData=null;if(!file)return;
  try{const bytes=await window.cg.read(file);if(serial!==this.serial||projectId!==this.api.project().id)return;this.resourceData=JSON.parse(new TextDecoder().decode(bytes).replace(/^\uFEFF/,''));if(this.body.isConnected&&this.body.closest('dialog').open&&this.body.querySelector('h2')?.textContent==='MQB 信息与编排')this.draw()}catch(e){if(serial===this.serial&&projectId===this.api.project().id)this.api.status('原生资源表读取失败：'+e.message)}
 }

 commit(change){try{this.api.edit(p=>editMqbInfo(p,change));this.api.afterEdit?.();this.draw()}catch(e){this.api.status('MQB 参数未修改：'+e.message);this.draw()}}
 input(parent,label,value,change,{type='text',options}={}){const l=node('label',label),i=node(options?'select':'input');l.className='field';if(options)for(const o of options){const x=node('option',o.label);x.value=o.value;i.append(x)}else{i.type=type;if(type==='number')i.step='any'}i.value=value??'';i.onchange=()=>change(type==='number'?Number(i.value):i.value);l.append(i);parent.append(l);return i}
 read(parent,label,value){const p=node('p');p.append(node('strong',label+'：'),node('span',String(value??'—')));parent.append(p)}
 draw(){const {project}=this.api,p=project(),b=this.body;b.replaceChildren(node('h2','MQB 信息与编排'));const nav=node('div');nav.className='mqb-tabs';for(const [id,label]of [['project','项目 / 输出'],['cuts','分镜'],['actors','角色资源'],['events','声音 / 特效'],['resources','原生资源表']]){const x=node('button',label);x.classList.toggle('active',this.tab===id);x.onclick=()=>{this.tab=id;this.draw()};nav.append(x)}b.append(nav);const content=node('div');content.id='mqbContent';b.append(content);
 if(this.tab==='project'){
 for(const [key,label,type]of [['name','工程名称','text'],['cgId','CG ID（决定 MQB 名称）','number'],['map','地图','text'],['fps','帧率（改变播放秒数）','number']])this.input(content,label,p[key],value=>this.commit({scope:'project',key,value}),{type});
 this.read(content,'导出 MQB 名称',mqbName(p.cgId)+'.mqb');this.read(content,'分镜总时长',p.cuts.reduce((s,c)=>s+c.duration,0)+' 帧 / '+(p.cuts.reduce((s,c)=>s+c.duration,0)/p.fps).toFixed(3)+' 秒');
 p.anchor.forEach((v,i)=>this.input(content,'场景原点 '+['X','Y','Z'][i],v,n=>{const value=[...p.anchor];value[i]=n;this.commit({scope:'project',key:'anchor',value})},{type:'number'}));
 this.read(content,'源封包',p.native?.originalSource||p.native?.source||'新建场景');this.read(content,'源封包 SHA256（只读）',p.native?.sourceHash);
 }else if(this.tab==='cuts'){
 p.cuts.forEach((c,index)=>{const d=node('fieldset');d.append(node('legend',`${index+1} · ${c.name}`));this.read(d,'导出分镜名',`cut${String((index+1)*10).padStart(4,'0')}`);this.input(d,'时长（帧）',c.duration,value=>this.commit({scope:'cut',id:c.id,key:'duration',value}),{type:'number'});this.read(d,'秒数',(c.duration/p.fps).toFixed(3));this.read(d,'源分镜索引（只读）',c.nativeCutIndex);content.append(d)});
 }else if(this.tab==='actors'){
 p.actors.forEach(a=>{const d=node('fieldset');d.append(node('legend',a.label));for(const [key,label]of [['label','显示名称'],['resourceName','原生资源实例名']])this.input(d,label,a[key],value=>this.commit({scope:'actor',id:a.id,key,value}));this.read(d,'骨架资源',a.assetId);this.read(d,'出现分镜',p.cuts.filter(c=>c.actors[a.id]).map(c=>c.name).join('、'));content.append(d)});
 }else if(this.tab==='events'){
 const c=p.cuts.find(c=>c.id===this.cutId)||p.cuts[0];this.input(content,'选择分镜',c.id,value=>{this.cutId=value;this.draw()},{options:p.cuts.map(c=>({value:c.id,label:c.name}))});
 if(this.api.addEvent)for(const kind of ['sound','fx']){
  const add=node('button',kind==='sound'?'＋ 新建音效':'＋ 新建特效');add.className='newCue';add.type='button';
  add.title=c.id===this.api.cut().id?'在当前帧插入':'在所选分镜第 0 帧插入';
  add.onclick=()=>{this.api.addEvent(kind,c.id);this.draw();const field=this.body.querySelector('fieldset:last-of-type');field?.scrollIntoView({block:'nearest'});field?.querySelector('input')?.select()};
  content.append(add)
 }
 if(!c.events.length)this.read(content,'词条','本分镜没有声音或特效词条');
 c.events.forEach(e=>{const d=node('fieldset');d.append(node('legend',(e.kind==='sound'?'声音':'特效')+' · '+e.label));const modify=(key,value)=>this.commit({scope:'event',cutId:c.id,id:e.id,key,value});
 for(const [key,label,type]of [['label','名称','text'],['resourceId','资源 ID','number'],...(e.kind==='sound'?[['soundType','声音类型','number'],['soundBank','试听搜索声库','text'],['gainDb','词条音量 (dB)','number']]:[]),['start','起始帧','number'],['duration','持续帧','number'],['dummy','DummyPoly ID','number'],['slot','槽位','number']])this.input(d,label,key==='gainDb'?(e[key]??0):e[key],v=>modify(key,v),{type});
 this.input(d,'绑定角色',e.owner||'',v=>modify('owner',v),{options:[{value:'',label:'世界 / 无角色'},...p.actors.filter(a=>c.actors[a.id]&&!a.helper).map(a=>({value:a.id,label:a.label}))]});
 for(const [name,value]of Object.entries(e.native?.fields||{}))if(!CANONICAL_NATIVE_FIELDS.has(name)&&['number','string','boolean'].includes(typeof value))this.input(d,'原生高级 · '+name,e.nativeOverrides?.[name]??value,v=>{try{this.api.edit(p=>setNativeOverride(p.cuts.find(x=>x.id===c.id).events.find(x=>x.id===e.id),name,v));this.draw()}catch(error){this.api.status(error.message)} });
 this.read(d,'原生来源索引（只读）',e.native?`${e.native.template?.cutIndex??'—'} / ${e.native.timeline} / ${e.native.disposition}`:'新建词条');content.append(d)});
 }else{
 this.read(content,'说明','原始资源表仅查看；角色实例和词条的可写字段请在对应分页修改。原始索引与未知结构保持只读。');const rows=this.resourceData?.Resources;
 if(!rows){this.read(content,'资源表',p.native?'正在读取或源缓存不可用':'新建场景的资源表在导出时生成');return}
 const search=this.input(content,'查找资源','',()=>{}),table=node('table');content.append(table);const render=()=>{table.replaceChildren();const head=node('tr');for(const s of ['索引','名称','类型','父资源索引','路径'])head.append(node('th',s));table.append(head);rows.forEach((r,i)=>{if(search.value&&!JSON.stringify(r).toLowerCase().includes(search.value.toLowerCase()))return;const row=node('tr');for(const v of [i,r.Name,r.Unk48,r.ParentIndex,r.Path||''])row.append(node('td',String(v)));table.append(row)})};search.oninput=render;render();
 }
 }
}
