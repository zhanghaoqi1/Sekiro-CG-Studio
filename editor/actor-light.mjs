import {renderFields} from './gparam-controls.mjs'
import {validateGparamValue} from './core/native-gparam.mjs'

const lightGroup=p=>p.nativeGparam?.groups.find(g=>g.selector==='Light')
const actors=(p,c)=>p.actors.filter(a=>!a.helper&&/^c\d{4}/.test(a.resourceName)&&c.actors[a.id]&&!c.protectedActorLights?.includes(a.id))
export function lightRows(p,c){
 return p.actors.flatMap(a=>{
  const lights=c.actorLights?.filter(x=>x.actorId===a.id)
  return lights?.length?[{kind:'light',name:'灯光 · '+a.resourceName,lights}]:[]
 })
}
export function checkLights(p){
 for(const c of p.cuts){
  if(!c.actorLights?.length)continue
  const g=lightGroup(p)
  if(!g)throw Error('请先在环境参数中读取含灯光的 GPARAM')
  const ends=new Map()
  for(const x of [...c.actorLights].sort((a,b)=>a.start-b.start)){
   if(!actors(p,c).some(a=>a.id===x.actorId))throw Error('灯光需要绑定本镜头内可用的角色')
   if(!Number.isSafeInteger(x.start)||x.start<0||!Number.isSafeInteger(x.duration)||x.duration<1)throw Error('请输入有效的起始帧和持续帧数')
   if(x.start<(ends.get(x.actorId)||0))throw Error('同一角色的灯光不能重叠，请先缩短原灯光或在播放头处分段')
   ends.set(x.actorId,x.start+x.duration)
   if(!g.profiles.some(profile=>profile.id===x.profileId))throw Error('灯光源编号不存在')
   for(const f of g.fields)validateGparamValue(f.type,x.values[f.key])
  }
 }
}
export function addLight(p,c,owner,frame){
 const g=lightGroup(p),cfg=c.nativeGparam?.groups[g?.key]
 if(!cfg)throw Error('请先点击分镜，在右侧「环境参数」读取 CG 原生配置或指定 GPARAM 文件')
 const all=actors(p,c),list=c.actorLights??=[]
 const a=owner?all.find(a=>a.id===owner):all.find(a=>!list.some(x=>x.actorId===a.id))||all[0]
 if(!a)throw Error('请先为当前分镜添加角色动作。含复杂原生灯光的角色保留源轨道，暂不支持修改')
 const clips=list.filter(x=>x.actorId===a.id)
 let start=clips.length?Math.floor(frame):0,end=Math.min(c.duration,...clips.filter(x=>x.start>start).map(x=>x.start))
 if(start>=end||clips.some(x=>x.start<=start&&x.start+x.duration>start))throw Error('此处已有灯光或超出本镜头。请选择灯光词条并在播放头处分段，或在空白时段添加')
 const x={id:crypto.randomUUID(),actorId:a.id,label:'角色灯光',start,duration:end-start,profileId:cfg.profileId,values:structuredClone(cfg.values)}
 list.push(x);return x.id
}
export function splitLight(c,id,frame){
 const x=c.actorLights.find(t=>t.id===id),end=x.start+x.duration,at=Math.round(frame)
 if(at<=x.start||at>=end)throw Error('请把播放头放到灯光词条内部')
 const next={...structuredClone(x),start:at,duration:end-at,id:crypto.randomUUID()}
 x.duration=at-x.start;c.actorLights.push(next);return next.id
}
export function renderLight(box,p,c,x,{field,button,change,remove,split,error}){
 const g=lightGroup(p),section=document.createElement('section')
 section.id='actorLightPanel';section.className='native-dof-panel'
 const title=document.createElement('h3');title.textContent='角色灯光 · LightSetting'
 const note=document.createElement('p');note.textContent='只影响绑定角色。默认复制本镜灯光，分段后可独立调整。切换为硬切，灰模预览不模拟游戏光照。'
 section.append(title,note);box.replaceChildren(section)
 const set=key=>v=>change(row=>row[key]=v)
 field(section,'灯光名称',x.label||'角色灯光',set('label'),{type:'text'})
 field(section,'绑定角色',x.actorId,set('actorId'),{options:actors(p,c).map(a=>({label:a.label===a.resourceName?a.label:a.label+' · '+a.resourceName,value:a.id}))})
 field(section,'起始帧',x.start,set('start'),{step:1,min:0})
 field(section,'持续帧数',x.duration,set('duration'),{step:1,min:1})
 section.append(button('在播放头处分段',split),button('删除灯光',remove))
 const use=cfg=>change(row=>{row.profileId=cfg.profileId??cfg.id;row.values=structuredClone(cfg.values)})
 field(section,'原生灯光预设',x.profileId,id=>use(g.profiles.find(z=>z.id===+id)),{options:g.profiles.map(z=>({label:'编号 '+z.id,value:z.id}))})
 section.append(button('重新复制本镜场景灯光',()=>use(c.nativeGparam.groups[g.key])))
 renderFields(section,g,x,(f,v)=>{try{change(row=>row.values[f.key]=v)}catch(e){error(e)}})
}
