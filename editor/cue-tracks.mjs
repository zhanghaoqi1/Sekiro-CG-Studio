import {cueTracks,eventCueTrack,addCueTrack,assignCueTrack} from './core/cue-tracks.mjs';
export {cueTrackRows} from './core/cue-tracks.mjs';
const label=kind=>kind==='sound'?'声音':'特效';
export function createCueTrackUI({getCut,edit,onCreate,onChange=()=>{}}){
 const activeByCut=new Map();
 const state=()=>{const id=getCut().id;if(!activeByCut.has(id))activeByCut.set(id,{});return activeByCut.get(id)};
 const active=kind=>cueTracks(getCut(),kind).find(t=>t.id===state()[kind])||cueTracks(getCut(),kind)[0];
 const activate=id=>{const track=cueTracks(getCut()).find(t=>t.id===id);if(track)state()[track.kind]=id};
 function add(kind){let track;const cutId=getCut().id;edit(p=>{track=addCueTrack(p.cuts.find(c=>c.id===cutId),kind)});activate(track.id);onChange();return track}
 function decorateTitle(title,row){
  title.classList.add('cueTrackTitle');title.dataset.cueTrackId=row.id;
  title.classList.toggle('selected',active(row.kind).id===row.id);
  title.title='点击选择此显示轨道；新增词条放入当前轨道。双击名称可重命名。';
  title.textContent='';const name=document.createElement('span');name.className='cueTrackName';name.textContent=row.name;
  title.append(name);title.onclick=()=>{if(active(row.kind).id!==row.id){activate(row.id);onChange()}};
  name.ondblclick=e=>{e.stopPropagation();const input=document.createElement('input');input.value=row.name;input.setAttribute('aria-label','显示轨道名称');name.replaceWith(input);input.focus();input.select();let done=false;const finish=save=>{if(done)return;done=true;if(save&&input.value.trim()){const cutId=getCut().id;edit(p=>{const c=p.cuts.find(c=>c.id===cutId);c.eventTracks=cueTracks(c);c.eventTracks.find(t=>t.id===row.id).name=input.value.trim()})}onChange()};input.onpointerdown=e=>e.stopPropagation();input.onclick=e=>e.stopPropagation();input.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter')finish(true);if(e.key==='Escape')finish(false)};input.onblur=()=>finish(true)};
  if(onCreate){
   const cue=document.createElement('button');
   cue.textContent='＋词条';cue.dataset.createCue=row.kind;
   cue.title='在「'+row.name+'」当前帧新建'+label(row.kind)+'词条';
   cue.setAttribute('aria-label',cue.title);
   cue.onclick=e=>{e.stopPropagation();activate(row.id);onCreate(row.kind)};
   title.append(cue);
  }
  const plus=document.createElement('button');plus.textContent='＋';plus.title=`新增${label(row.kind)}显示轨道`;plus.setAttribute('aria-label',plus.title);plus.onclick=e=>{e.stopPropagation();add(row.kind)};title.append(plus);
 }
 function renderEventSelector(box,event){
  const field=document.createElement('label');field.className='field';field.textContent='显示轨道';
  const select=document.createElement('select');select.setAttribute('aria-label','声音或特效显示轨道');
  for(const track of cueTracks(getCut(),event.kind)){const option=document.createElement('option');option.value=track.id;option.textContent=track.name;select.append(option)}
  select.value=eventCueTrack(getCut(),event)?.id||'';
  select.onchange=()=>{const cutId=getCut().id;edit(p=>assignCueTrack(p.cuts.find(c=>c.id===cutId),event.id,select.value));activate(select.value);onChange()};field.append(select);box.append(field);
 }
 function installToolbar(parent){for(const kind of ['sound','fx']){const button=document.createElement('button');button.textContent=`＋ ${label(kind)}轨道`;button.dataset.addCueTrack=kind;button.onclick=()=>add(kind);parent.append(button)}}
 return {active,activate,add,decorateTitle,renderEventSelector,installToolbar};
}
