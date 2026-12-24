// Workbench chrome. Existing commands, input handlers and drag targets stay attached.
const $=id=>document.getElementById(id)
const q=s=>document.querySelector(s)
const make=(tag,cls,text='')=>{
 const el=document.createElement(tag)
 el.className=cls;el.textContent=text
 return el
}
const glyphs={
 grid:'M3 3h18v18H3ZM9 3v18m6-18v18M3 9h18M3 15h18',
 mark:'M3 5h7l-4 6H0z M13 5h7l-4 6H9z M23 5l-4 6h5V5z M1 14h22v6H1z',
 reel:'M3 4h18v16H3zM7 4v16m10-16v16M3 9h4m-4 6h4m10-6h4m-4 6h4M7 12h10',
 layers:'M12 3 2 8l10 5 10-5zM2 12l10 5 10-5M2 16l10 5 10-5',
 folder:'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v10H3ZM3 10h18',
 camera:'M3 5h12v14H3ZM15 10l6-4v12l-6-4',
 actor:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 20a8 6 0 0 1 16 0',
 focus:'M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6M16 12a4 4 0 1 0-8 0 4 4 0 1 0 8 0',
 sound:'M3 11v2m4-7v12m5-15v18m5-14v10m4-7v4',
 fx:'M10 3q0 9 8 9-8 0-8 9 0-9-8-9 8 0 8-9M19 2v6m-3-3h6',
 subtitle:'M3 4h18v16H3ZM6 12h4m3 0h5M6 16h12',
 light:'M16 12a4 4 0 1 0-8 0 4 4 0 0 0 8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
 key:'M12 2 22 12 12 22 2 12ZM8 12h8m-4-4v8',
 fxMove:'M12 2v20M2 12h20M9 5l3-3 3 3m-6 14 3 3 3-3M5 9l-3 3 3 3m14-6 3 3-3 3',
 film:'M3 5h18v14H3zM3 9h18M7 5l-2 4m8-4-2 4m8-4-2 4',
 iris:'M22 12a10 10 0 1 0-20 0 10 10 0 1 0 20 0M9 2l6 10m5-6H10M22 13H10m7 8-6-10m-7 7h10M3 10h10',
 gear:'M3 6h9m4 0h5M3 18h3m4 0h11M12 4h4v4h-4zM6 16h4v4H6z',
 help:'M21 12a9 9 0 1 0-18 0 9 9 0 1 0 18 0M9 9a3 3 0 1 1 4 3q-1 .5-1 2M12 17v.2',
 list:'M4 6h2m4 0h10M4 12h2m4 0h10M4 18h2m4 0h10',
 card:'M3 3h18v12H3zM3 20h13',
 prev:'M6 5v14M18 5 8 12l10 7z',
 next:'M18 5v14M6 5l10 7-10 7z',
 loop:'M4 12V9a3 3 0 0 1 3-3h13m-3-3 3 3-3 3M20 12v3a3 3 0 0 1-3 3H4m3-3-3 3 3 3',
 refresh:'M20 10a8 8 0 1 0-1 7M20 4v6h-6',
 expand:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
 fit:'M4 4v16M20 4v16M7 12h10m-7-3-3 3 3 3m4-6 3 3-3 3',
 left:'M15 6l-6 6 6 6',right:'M9 6l6 6-6 6',
 path:'M3 19h4v-4H3ZM17 4h4v4h-4ZM7 17c17 0-7-11 10-11',
 view:'M2 12q10-15 20 0-10 15-20 0ZM15 12a3 3 0 1 0-6 0 3 3 0 1 0 6 0',
 wave:'M2 12h5l3-9 4 18 3-9h5',plus:'M12 5v14M5 12h14',
 minus:'M5 12h14',zoom:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',
 time:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2'
}
function art(name){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path')
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true')
 svg.classList.add('glyph');p.setAttribute('d',glyphs[name]||glyphs.layers);svg.append(p)
 return svg
}
function pictogram(button,name,label){
 const svg=name?art(name):button.querySelector('svg')
 button.title=label;button.setAttribute('aria-label',label)
 button.replaceChildren(svg);button.classList.add('iconBtn')
 return button
}
function iconButton(name,title,fn){
 const b=pictogram(make('button',''),name,title)
 b.onclick=fn;return b
}
function pack(cls,...contents){
 const div=make('div',cls);div.append(...contents);return div
}
function navigation(){
 const bar=$('toolbar'),brand=make('strong','brandName','CG Studio')
 brand.prepend(art('mark'))
 brand.title='SEKIRO CG STUDIO'
 const title=$('projectName'),status=$('status')
 const footer=q('body>footer')
 footer.insertBefore(status,footer.lastElementChild)
 pictogram($('studioHelp'),'help','快捷键与视口操作')
 for(const [id,title] of [['save','保存工程 · Ctrl + S'],['open','打开工程']])pictogram($(id),null,title)
 const menus=Array.from(bar.children).filter(b=>b.id.endsWith('MenuButton')||b.classList.contains('studioMenu')&&b.id!=='importButtonMenu')
 const commands=pack('appActions',$('undo'),$('redo'),make('i','rule'),$('open'),$('save'),$('importButton'),$('importButtonMenu'),make('i','rule'),$('studioHelp'),$('settings'),$('export'))
 bar.replaceChildren(pack('appMenus',brand,...menus),title,commands)
 q('body>header').hidden=true
 new MutationObserver(()=>title.title=title.textContent).observe(title,{childList:true})
}
function library(api){
 for(const [i,name] of ['film','layers','folder'].entries())$('bankTab'+i).prepend(art(name))
 const pane=$('cuts'),title=pane.previousElementSibling,number=make('span','count')
 title.firstChild.textContent='镜头'
 title.firstChild.after(number)
 const change=iconButton('list','切换紧凑列表',()=>{
  const compact=pane.classList.toggle('compact')
  pictogram(change,compact?'card':'list',compact?'切换大图':'切换紧凑列表')
  try{localStorage.setItem('studio.shotDensity',compact?'compact':'poster')}catch{}
  pane.querySelector('.active')?.scrollIntoView({block:'nearest'})
 })
 try{if(localStorage.getItem('studio.shotDensity')==='compact')change.click()}catch{}
 $('pinShot').classList.add('iconBtn')
 $('pinShot').before(change)
 pictogram($('refreshShots'),'refresh','刷新分镜缩略图')
 pictogram($('newCut'),'plus','添加或复制分镜')
 const remove=title.querySelector('button:last-child')
 if(remove&&remove!==$('newCut'))pictogram(remove,'minus','删除当前分镜')
 return ()=>{
  const p=api.project()
  number.textContent=p.cuts.length
  Array.from(pane.children).forEach((b,i)=>{
   const c=p.cuts[i],poster=b.querySelector('.poster'),meta=b.querySelector('.shotMeta')
   if(!poster)return
   const seq=String(i+1).padStart(2,'0')
   poster.append(make('span','shotNumber',seq),make('span','shotDuration',(c.duration/p.fps).toFixed(2)+' s'))
   meta.querySelector('small').textContent=c.name
   b.setAttribute('aria-current',c.id===api.cut().id?'true':'false')
  })
 }
}
function viewport(api){
 const title=make('strong','shotName')
 const toggle=iconButton('focus','专注构图 · 收起两侧面板',()=>setFocus(!document.body.classList.contains('compose')))
 toggle.id='composeView'
 function setFocus(value){
  document.body.classList.toggle('compose',value)
  const text=value?'恢复两侧面板':'专注构图 · 收起两侧面板'
  toggle.title=text;toggle.setAttribute('aria-label',text);toggle.setAttribute('aria-pressed',String(value))
 }
 setFocus(false)
 const guides=make('div','compositionGrid')
 guides.setAttribute('aria-hidden','true')
 const canvas=api.view.renderer.domElement
 const align=()=>{
  for(const k of ['left','top','width','height'])guides.style[k]=canvas.style[k]
 }
 new MutationObserver(align).observe(canvas,{attributes:true,attributeFilter:['style']})
 align();$('viewport').append(guides)
 const grid=iconButton('grid','切换三分线',()=>{
  guides.hidden=!guides.hidden
  grid.setAttribute('aria-pressed',String(!guides.hidden))
 })
 grid.id='guideToggle';grid.setAttribute('aria-pressed','true')
 $('previewFullscreen').before(grid,toggle)
 $('resetLayout').addEventListener('click',()=>setFocus(false))
 for(const name of ['tab','reveal']){
  const fn=api[name]
  api[name]=(...args)=>{setFocus(false);return fn(...args)}
 }
 document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!e.defaultPrevented&&!document.body.classList.contains('workspace-preview-maximized')&&!q('dialog[open],:popover-open')&&document.body.classList.contains('compose'))setFocus(false)
 })
 const step=delta=>{
  const index=api.project().cuts.findIndex(c=>c.id===api.cut().id)
  $('cuts').children[index+delta]?.click()
 }
 const prev=iconButton('left','上一镜',()=>step(-1)),next=iconButton('right','下一镜',()=>step(1))
 const nav=pack('shotStepper',prev,title,next)
 const modes=pack('viewSwitch',$('cameraView'),$('freeView'))
 $('viewTools').prepend(modes)
 $('viewTools').querySelector('.rule')?.remove()
 $('cameraTools').before(nav)
 $('viewMore').prepend(art('view'));$('cameraTools').prepend(art('path'))
 pictogram($('previewFullscreen'),'expand','全屏预览 · Esc 返回')
 return ()=>{
  const c=api.cut(),cuts=api.project().cuts,i=cuts.findIndex(item=>item.id===c.id)
  title.textContent=c.note||c.name
  title.title=c.name+' · '+title.textContent
  prev.disabled=i===0;next.disabled=i===cuts.length-1
 }
}
function transport(){
 const t=q('.transport')
 for(const [id,name,label] of [['loop','loop','循环播放'],['prev','prev','上一帧'],['next','next','下一帧'],['fitTimeline','fit','适配分镜长度']])pictogram($(id),name,label)
 const input=id=>$(id).closest('label')
 const zoom=input('zoom')
 zoom.firstChild.replaceWith(art('zoom'));zoom.title='时间轴缩放'
 const frame=input('frame'),end=input('cutDuration'),fps=input('fps')
 frame.firstChild.textContent='帧';end.firstChild.textContent='/'
 const readout=pack('readout',$('timecode'),frame,end,fps)
 const playback=pack('playback',$('prev'),$('play'),$('next'),$('loop'))
 const edit=pack('timelineEdits',$('trackAdd'),$('trackAddMenu'),make('i','rule'),$('splitTimeline'),$('addKey'),$('curveTab'),make('i','rule'),$('fitTimeline'),zoom)
 const range=$('rangeReadout')
 t.replaceChildren(readout,playback,edit,range)
 const label=q('#timeline .ruler .trackTitle')
 label.replaceChildren(art('layers'),document.createTextNode('时间轴'))
 const play=$('play')
 const update=()=>{const playing=play.textContent.includes('Ⅱ');play.classList.toggle('playing',playing);play.setAttribute('aria-label',playing?'暂停':'播放')}
 new MutationObserver(update).observe(play,{childList:true});update()
}
function inspector(){
 let zoom,number,lastFov
 function render(){
  const box=$('properties')
  number=null;zoom=null;lastFov=null
  for(const group of box.querySelectorAll(':scope>details')){
   const label=group.querySelector(':scope>summary')
   if(!label)continue
   const name=label.textContent
  const key=[['变换','fxMove'],['分镜','film'],['焦点','focus'],['景深','iris'],['震动','wave'],['过渡','layers'],['布光','light'],['关键帧','key'],['时间','time'],['动作','actor'],['透明度','view'],['相机','camera']].find(([word])=>name.includes(word))
   label.prepend(art(key?.[1]||'gear'))
   if(/相机变换|当前帧变换/.test(name))group.classList.add('transformGroup')
  }
  box.querySelectorAll('.quickLinks button').forEach((b,i)=>b.prepend(art(i?'light':'iris')))
  for(const line of box.querySelectorAll('.transformGroup .hint')){
   const match={'当前帧相机位置（游戏坐标）':'位置','当前帧相机旋转（度）':'旋转','位置偏移（米）':'位置偏移','旋转（度）':'旋转'}[line.textContent]
   if(!match)continue
   line.title=line.textContent;line.classList.add('xyzTitle')
   line.textContent=match
   line.append(make('small','units',match==='旋转'?'°':'m'))
  }
  const field=[...box.querySelectorAll('.transformGroup .sectionBody>label.field')].find(l=>l.textContent.includes('水平视野角'))
  if(field){
   number=field.querySelector('input')
   zoom=make('input','fovRange');zoom.type='range';zoom.min=number.min;zoom.max=number.max;zoom.step=number.step
   zoom.setAttribute('aria-label','水平视野角')
   field.classList.add('lensField')
   field.after(zoom)
   zoom.oninput=()=>{number.value=zoom.value}
   zoom.onchange=()=>{number.value=zoom.value;number.dispatchEvent(new Event('change',{bubbles:true}))}
  }
 }
 function sync(){
  if(zoom&&number&&document.activeElement!==zoom&&lastFov!==number.value){lastFov=number.value;zoom.value=lastFov}
 }
 return {render,sync}
}

export function mountWorkbench(api){
 document.body.id='studio'
 const link=make('link','');link.rel='stylesheet';link.href='./workbench.css'
 document.head.append(link)
 navigation()
 const updateShots=library(api),updateViewport=viewport(api),properties=inspector()
 transport()
 function decorateTracks(){
  for(const lane of $('tracks').children){
   const head=lane.querySelector('.trackTitle')
   if(!head||head.querySelector('.glyph'))continue
   head.prepend(art(lane.dataset.kind))
  }
 }
 new MutationObserver(decorateTracks).observe($('tracks'),{childList:true})
 return {
  shots:updateShots,
  render(){updateViewport();properties.render();properties.sync();decorateTracks()},
  sync:properties.sync
 }
}
