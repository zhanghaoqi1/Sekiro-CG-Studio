import {validateProject} from './project.mjs';
import {setCutDuration} from './timeline.mjs';
export function mqbName(id){return `s${String(Math.floor(id/1000000)).padStart(2,'0')}_${String(Math.floor(id/10000)%100).padStart(2,'0')}_${String(id%10000).padStart(4,'0')}`}
export function editMqbInfo(project,change){
 const p=structuredClone(project),integer=(v,min,max)=>{if(!Number.isSafeInteger(v)||v<min||v>max)throw Error('请输入范围内的整数');return v};
 if(change.scope==='project'){
  const {key,value}=change;
  if(key==='cgId')p.cgId=integer(value,0,99999999);
  else if(key==='fps')p.fps=integer(value,1,240);
  else if(key==='map'){if(!/^m\d{2}_\d{2}$/.test(value))throw Error('地图格式应为 m10_00');p.map=value}
  else if(key==='anchor'){if(!Array.isArray(value)||value.length!==3||value.some(x=>!Number.isFinite(x)))throw Error('场景原点需要三个有限坐标');p.anchor=[...value];for(const c of p.cuts)if(c.nativeAnchor)c.nativeAnchor=[...value]}
  else if(key==='name'){if(typeof value!=='string'||!value.trim())throw Error('工程名称不能为空');p.name=value}
  else throw Error('不支持编辑此工程字段');
 }else if(change.scope==='cut'){
  const c=p.cuts.find(c=>c.id===change.id);if(!c)throw Error('分镜不存在');
  if(change.key==='duration')setCutDuration(c,integer(change.value,1,1000000));
  else throw Error('分镜导出名称由顺序生成，请使用分镜时长字段');
 }else if(change.scope==='actor'){
  const a=p.actors.find(a=>a.id===change.id);if(!a)throw Error('角色不存在');
  if(change.key==='resourceName'){if(!/^[cd]\d{4}_\d{4}$/.test(change.value))throw Error('实例名格式应为 c9904_0000');if(p.actors.some(x=>x.id!==a.id&&x.resourceName===change.value))throw Error('资源实例名重复');a.resourceName=change.value}
  else if(change.key==='label')a.label=String(change.value);
  else throw Error('不支持编辑此角色字段');
 }else if(change.scope==='event'){
  const e=p.cuts.find(c=>c.id===change.cutId)?.events.find(e=>e.id===change.id);if(!e)throw Error('词条不存在');const {key,value}=change;
  if(['resourceId','soundType','dummy','slot','start','duration'].includes(key)){integer(value,key==='dummy'||key==='slot'?-1:key==='duration'?1:0,key==='soundType'?10:2147483647);e[key]=value}
  else if(key==='owner'){if(value&&!p.actors.some(a=>a.id===value))throw Error('绑定角色不存在');e.owner=value||null}
  else if(key==='gainDb'&&e.kind==='sound'){
   if(!Number.isFinite(value)||value< -60||value>24)throw Error('音量范围为 -60 至 +24 dB');
   e.gainDb=Math.round(value*10)/10;
  }
  else if(key==='label'||key==='soundBank')e[key]=String(value);
  else throw Error('不支持编辑此词条字段');

 }else throw Error('编辑目标无效');
 validateProject(p);Object.assign(project,p);return p;
}
