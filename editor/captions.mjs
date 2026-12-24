// Project-local caption editing. The backend assigns safe TalkParam IDs on export.
export const subtitleId=s=>s.id||String(s.talkParamId);
const ordered=c=>[...(c.subtitles||[])].sort((a,b)=>a.start-b.start)
export function newSubtitle(c,frame,fps){
 let start=Math.min(Math.max(Math.round(frame),0),c.duration-1),end=c.duration;
 for(const s of ordered(c)){
  if(s.start+s.duration<=start)continue;
  if(s.start>start){end=s.start;break}
  start=s.start+s.duration
 }
 if(start>=end)throw Error('播放头之后没有空位，请移动播放头或缩短已有字幕');
 const s={id:crypto.randomUUID(),start,duration:Math.min(end-start,Math.max(1,Math.round(2.5*fps))),text:'新字幕'};
 (c.subtitles??=[]).push(s);return s
}
export function updateSubtitle(c,id,change){
 const s=c.subtitles.find(x=>subtitleId(x)===id);if(!s)throw Error('字幕已删除');
 const next={...s,...change},end=next.start+next.duration;
 if(!Number.isInteger(next.start)||!Number.isInteger(next.duration)||next.start<0||next.duration<1||end>c.duration)throw Error('字幕需要至少一帧，并且不能超出分镜');
 if(!next.text.trim())throw Error('请填写字幕内容，或删除这条字幕');
 if(c.subtitles.some(x=>x!==s&&x.start<end&&x.start+x.duration>next.start))throw Error('字幕与相邻词条重叠，请调整起止帧');
 Object.assign(s,next)
}
export function deleteSubtitle(c,id){
 const s=c.subtitles?.find(x=>subtitleId(x)===id);
 if(s?.talkParamId)c.subtitleManagedIds=[...new Set([...(c.subtitleManagedIds||[]),s.talkParamId])];
 c.subtitles=(c.subtitles||[]).filter(x=>subtitleId(x)!==id)
}
export function subtitleAt(c,frame){return c.subtitles?.find(s=>s.start<=frame&&frame<s.start+s.duration)?.text||''}
export function captionEditor(api){
 const {getCut,edit,select,current,field,button,el,report}=api;
 function modify(id,changes){
  const cid=getCut().id;
  edit(p=>updateSubtitle(p.cuts.find(x=>x.id===cid),id,changes));
 }
 function remove(id){
  const cid=getCut().id;select(null);
  edit(p=>deleteSubtitle(p.cuts.find(x=>x.id===cid),id))
 }
 function create(){
  api.pause();const cid=getCut().id;let s;
  edit(p=>{s=newSubtitle(p.cuts.find(x=>x.id===cid),current(),p.fps)});
  select(s);api.render();
  const scroll=document.getElementById('timelineScroll'),lane=document.querySelector('.subtitleLane');
  if(lane&&scroll){
   const sc=scroll.getBoundingClientRect(),rc=lane.getBoundingClientRect();
   if(rc.bottom>sc.bottom-12||rc.top<sc.top+36)scroll.scrollTop+=rc.top-sc.top-sc.height/2;
   const node=lane.querySelector('.selected'),r=node?.getBoundingClientRect();
   const edge=lane.previousElementSibling?.getBoundingClientRect().right??sc.left;
   if(r&&(r.left<edge||r.left>sc.right-30))scroll.scrollLeft+=r.left-edge-12;
  }
  const box=document.getElementById('subtitleText');box?.focus({preventScroll:true});box?.select()
 }
 function inspect(box,s){
  const id=subtitleId(s);box.replaceChildren(el('h3','','字幕 · 简体中文'));
  const text=el('textarea');text.id='subtitleText';text.rows=4;text.value=s.text;
  text.setAttribute('aria-label','字幕内容');
  function commit(){
   if(text.value===s.text)return;
   try{modify(id,{text:text.value.trim()})}catch(e){text.value=s.text;api.preview();report(e)}
  }
  text.oninput=()=>api.preview(text.value);
  text.onchange=commit;
  text.onkeydown=e=>{
   if(e.isComposing)return;
   if(e.key==='Escape'){text.value=s.text;api.preview();text.blur()}
   if(e.ctrlKey&&(e.key==='Enter'||e.key.toLowerCase()==='s')){
    e.preventDefault();commit();if(e.key.toLowerCase()==='s')document.getElementById('save').click()
   }
  };
  box.append(text,el('div','hint','Enter 换行，Ctrl+Enter 确认。移开焦点自动保存本次编辑。'));
  field(box,'起始帧',s.start,v=>modify(id,{start:v}),{min:0,max:getCut().duration-s.duration,step:1}).id='subtitleStart';
  field(box,'持续帧',s.duration,v=>modify(id,{duration:v}),{min:1,max:getCut().duration-s.start,step:1}).id='subtitleDuration';
  box.append(el('div','hint','第 '+s.start+' 至 '+(s.start+s.duration-1)+' 帧，约 '+(s.duration/api.fps()).toFixed(2)+' 秒'),
    el('div','hint','导出 MQB / 封包时同步生成 param 和 msg。已有对白会保留。'),
    button('定位到字幕开头',()=>api.seek(s.start)),button('删除字幕',()=>remove(id)))
 }
 return {inspect,modify,remove,create}
}
