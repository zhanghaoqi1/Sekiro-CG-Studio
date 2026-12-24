import {validateMotionFX} from './core/motion-fx.mjs';
const names={shake:'震动',sway:'自然摇晃'};
export function renderMotionFX(box,{cut,edit,frame,range,el,button,field,fps}){
 const list=cut.camera.motionFX||[];
 const area=el('div','motionFX');
 area.append(el('h3','','镜头震动与自然摇晃'));
 const update=fn=>edit(p=>{
  const cam=p.cuts.find(c=>c.id===cut.id).camera;
  fn(cam.motionFX??=[]);
  validateMotionFX(cam.motionFX);
  if(!cam.motionFX.length)delete cam.motionFX;
 });
 const seed=()=>Math.floor(Math.random()*100000);
 const add=kind=>{
  const r=range(),shake=kind==='shake',use=r?.cutId===cut.id&&r.end-r.start>=2;
  const start=use?Math.round(r.start):shake?Math.max(0,Math.min(cut.duration-2,Math.round(frame()))):0;
  const end=use?Math.round(r.end):shake?Math.min(cut.duration,start+Math.round(fps*.5)):cut.duration;
  const effect={kind,id:crypto.randomUUID(),start,end,enabled:true,strength:shake?42:22,speed:1,envelope:shake?'hit':'ease',seed:seed()};
  update(items=>items.push(effect));
 };
 for(const kind of Object.keys(names)){
  const b=button('＋ '+names[kind],()=>add(kind));b.id='add-'+kind;area.append(b);
 }
 area.append(el('div','hint','Shift 拖选时间范围后添加。未选范围时，震动从当前帧起约半秒，摇晃覆盖整镜。效果叠加到预览与导出，保留原关键帧。'));
 list.forEach((e,i)=>{
  const card=el('div','motionCard');
  card.style.cssText='border-left:2px solid #309e98;padding-left:9px;margin:10px 0';
  card.append(el('div','',names[e.kind]+' '+(i+1)+(e.enabled?'':' · 已关闭')));
  const inputs={};
  const num=(key,title,min,max,step)=>{const input=field(card,title,e[key],()=>{},{min,max,step});input.id='fx-'+key+'-'+i;inputs[key]=input};
  num('start','起始帧',0,undefined,1);num('end','结束帧',2,undefined,1);
  num('strength',e.kind==='shake'?'震动幅度 0–100':'摇晃程度 0–100',0,100,.1);
  num('speed','速度倍率',.1,3,.1);
  const mode=field(card,'强度变化',e.envelope,()=>{},{options:[{value:'hit',label:'瞬间冲击，逐渐衰减'},{value:'ease',label:'平滑进入和退出'}]});
  const apply=button('应用修改',()=>{
   const values=Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,v.valueAsNumber]));
   update(items=>Object.assign(items[i],values,{envelope:mode.value}));
  });
  apply.id='fx-apply-'+i;
  card.append(apply,button(e.enabled?'关闭':'启用',()=>update(items=>items[i].enabled=!e.enabled)),button('换一组波形',()=>update(items=>items[i].seed=seed())),button('删除',()=>update(items=>items.splice(i,1))));
  if(e.end>cut.duration)card.append(el('div','hint','超出分镜的部分不播放。'));
  area.append(card);
 });
 box.append(area);
}
