import {createPreviews} from './shot-previews.mjs'
import {mountWorkbench} from './workbench.mjs'
import {keyAction,actorClip,actorPose} from './core/selection-keys.mjs'
import {eulerFromQuaternionContinuous,quaternionFromEuler} from './core/rotation-curves.mjs'

const $=id=>document.getElementById(id)
function node(tag,cls,text){
 const n=document.createElement(tag)
 if(cls)n.className=cls
 if(text)n.textContent=text
 return n
}
function action(text,fn,id){
 const b=node('button','',text)
 if(id)b.id=id
 b.type='button';b.onclick=fn
 return b
}
const paths={
 save:'M4 3h12l4 4v14H4z M8 3v7h8V3M8 21v-7h8v7',
 open:'M3 18V5h7l2 3h8v3M3 19l3-8h16l-3 8Z',
 undo:'M9 5L3 11l6 6M3 11h11q6 0 6 7',
 redo:'M15 5l6 6-6 6m6-6H10q-6 0-6 7',
 export:'M4 14v6h16v-6M12 16V3m-5 5 5-5 5 5',
 cameraView:'M2 6h13v12H2zM15 10l7-4v12l-7-4',
 freeView:'M12 2l9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10',
 previewFullscreen:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
 curveTab:'M3 19C15 19 9 5 21 5M3 16v5m18-18v5',
 splitTimeline:'M8 7a3 3 0 1 0-6 0 3 3 0 1 0 6 0M8 17a3 3 0 1 0-6 0 3 3 0 1 0 6 0M8 8l13 10M8 16l13-11',
 settings:'M3 7h4m4 0h10M3 17h10m4 0h4M7 4h4v6H7zM13 14h4v6h-4z',
 add:'M12 4v16M4 12h16',
 pin:'M3 6h5l2-3h4l2 3h5v14H3zM16 13a4 4 0 1 0-8 0 4 4 0 1 0 8 0'
}
function icon(b,name,only=false){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),p=document.createElementNS(ns,'path')
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');p.setAttribute('d',paths[name]);svg.append(p)
 if(only){b.title=b.title||b.textContent;b.setAttribute('aria-label',b.title);b.textContent=''}
 b.prepend(svg)
}
function initMenus(api){
 let current
 $('sceneTransform').style.removeProperty('position')
 const themes=['graphite','noir'].map((id,i)=>action(['石墨青','墨黑 · 香槟金'][i],()=>applyTheme(id,true),'theme-'+id))
 function applyTheme(id,save){
  document.documentElement.dataset.studioTheme=id
  for(const b of themes){
   const active=b.id==='theme-'+id
   b.classList.toggle('active',active)
   b.setAttribute('aria-pressed',String(active))
  }
  if(save)try{localStorage.setItem('studio.appearance',id)}catch{}
 }
 let theme
 try{theme=localStorage.getItem('studio.appearance')}catch{}
 applyTheme(theme==='noir'?'noir':'graphite')
 function close(restore=false){
  if(!current)return
  const {trigger,panel}=current
  current=null;panel.hidePopover();trigger.setAttribute('aria-expanded','false')
  if(restore)trigger.focus()
 }
 function menu(id,label,items){
  const panel=node('div','studioMenu'),trigger=node('button','menuToggle',label)
  panel.popover='manual';panel.id=id+'Menu';trigger.id=id
  trigger.setAttribute('aria-expanded','false');trigger.setAttribute('aria-controls',panel.id)
  for(const entry of items){
   if(entry==='-'){panel.append(node('hr'));continue}
   const item=typeof entry==='string'?$(entry):entry
   if(!item)throw Error('菜单项目不存在 '+entry)
   panel.append(item)
  }
  trigger.onclick=e=>{
   if(current?.trigger===trigger)return close()
   close()
   const r=trigger.getBoundingClientRect()
   current={trigger,panel};trigger.setAttribute('aria-expanded','true');panel.showPopover()
   panel.style.left=Math.max(6,Math.min(innerWidth-panel.offsetWidth-6,r.left))+'px'
   panel.style.top=(r.bottom+5+panel.offsetHeight>innerHeight?Math.max(6,r.top-panel.offsetHeight-5):r.bottom+5)+'px'
   if(!e.detail)panel.querySelector('button:not(:disabled)')?.focus()
  }
  panel.addEventListener('click',e=>{if(e.target.closest('button'))close()},true)
  return [trigger,panel]
 }
 document.addEventListener('pointerdown',e=>{if(current&&!current.trigger.contains(e.target)&&!current.panel.contains(e.target))close()},true)
 document.addEventListener('focusin',e=>{if(current&&!current.panel.contains(e.target)&&!current.trigger.contains(e.target))close()})
 document.addEventListener('keydown',e=>{
  if(!current)return
  if(e.key==='Escape'){close(true);e.stopImmediatePropagation();e.preventDefault();return}
  if(['ArrowDown','ArrowUp'].includes(e.key)){
   const buttons=[...current.panel.querySelectorAll('button:not(:disabled)')],i=buttons.indexOf(document.activeElement)
   buttons[(i+(e.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length]?.focus()
   e.preventDefault()
  }
  if(!e.ctrlKey&&!e.metaKey)e.stopPropagation()
 },true)
 window.addEventListener('resize',()=>close())
 window.addEventListener('blur',()=>close())
 const original=new Map([...document.querySelectorAll('[id]')].map(n=>[n.id,n]))
 const copy=(id,text)=>action(text||original.get(id).textContent,()=>original.get(id).click())
 const bar=$('toolbar'),view=$('viewTools'),timeline=document.querySelector('.transport')
 const rename={importCG:'导入原生 CG…',importCGMotion:'从其他 CG 提取动作…',addModel:'导入模型与装备…',sceneSettings:'场景坐标与整体位置…',exportGparam:'仅导出环境与光照 · GPARAM',mqbInfo:'原生事件数据 · MQB',export:'导出 CG',cameraView:'镜头',freeView:'自由观察',adoptShotView:'同步到镜头机位',recordView:'记录观察机位',rotateCamera:'旋转',moveCamera:'平移',moveFocus:'移动焦点',lightPlacement:'可视化布光',showPath:'相机轨迹',showBones:'角色骨架',showGround:'地面与地图',addSound:'新建音效',addFX:'新建特效',addSubtitle:'添加字幕',addLight:'角色灯光',splitTimeline:'分割',newProjectWindow:'新建工程窗口'}
 for(const [id,label]of Object.entries(rename))$(id).textContent=label
 const sections=[
  menu('fileMenuButton','文件',['new','newProjectWindow',copy('open','打开工程…'),copy('save','保存工程     Ctrl + S'),'-','importCG','exportGparam',copy('export','导出 MQB / CG 封包…'),'-',copy('settings','偏好设置…')]),
  menu('editMenuButton','编辑',[copy('undo','撤销     Ctrl + Z'),copy('redo','重做     Ctrl + Y'),'-',...api.clipActions.map(([label,fn])=>action(label,fn)),'-',copy('splitTimeline','在播放头分割     S'),'batchKeys',action('同时记录相机与焦点',api.both,'keyBoth')]),
  menu('sceneMenuButton','场景',['addActor','addModel','importCGMotion','-','importMap','ground','sceneSettings','sceneTransform']),
  menu('shotMenuButton','镜头',[copy('cameraPath'),copy('twoPoint'),'-',action('景深设置',()=>api.reveal('nativeDofPanel')),action('环境与布光',()=>api.reveal('nativeGparamPanel')),copy('lightPlacement'),'-',copy('recordView','记录当前视角'),copy('adoptShotView')]),
  menu('windowMenuButton','窗口',[action('分镜列表',()=>api.tab(0)),action('角色与场景',()=>api.tab(1)),action('素材库',()=>api.tab(2)),copy('curveTab','曲线编辑器'),copy('previewFullscreen','全屏预览'),'-',node('small','menuCaption','界面外观'),...themes,'-','mqbInfo','resetLayout'])
 ]
 const addMenu=menu('importButton','添加',[copy('newCut','新增分镜'),copy('addActor','添加角色'),copy('addModel'),copy('importCG'),copy('importCGMotion'),copy('importMap')])
 bar.replaceChildren(...sections.flat(),node('i','rule'),$('open'),$('save'),$('undo'),$('redo'),node('i','rule'),...addMenu,node('span','spacer'),$('settings'),$('export'))
 const more=menu('viewMore','显示',['showPath','showBones','showGround','dof',copy('resetLayout')])
 const lens=menu('lensMore','观察设置',['adoptShotView','recordViewRotation','resetFreeRoll',$('flySpeed').parentElement,$('observerFov').parentElement,$('shotFov').parentElement])
 const vTools=menu('cameraTools','运镜',['twoPoint','cameraPath','lightPlacement',copy('sceneTransform','场景整体变换')])
 view.replaceChildren($('cameraView'),$('freeView'),node('i','rule'),$('moveCamera'),$('rotateCamera'),$('moveFocus'),...lens,$('recordView'),...vTools,node('span','spacer'),...more,$('previewPlay'),$('previewFullscreen'))
 const addTrack=menu('trackAdd','添加',['addSubtitle','addSound','addFX','addLight','-',...timeline.querySelectorAll('[data-add-cue-track]')])
 timeline.querySelector('.spacer').before(...addTrack)
 $('splitTimeline').title='分割当前片段 · S'
 $('undo').title='撤销 · Ctrl + Z';$('redo').title='重做 · Ctrl + Y'
 $('export').title='导出 MQB 与 CG 封包'
 for(const id of ['open','save','undo','redo','settings','export','cameraView','freeView','splitTimeline','curveTab'])icon($(id),id,['undo','redo','settings'].includes(id))
 for(const id of ['importButton','trackAdd'])icon($(id),'add')
 const header=document.querySelector('body>header')
 header.querySelector('.badge').remove()
 const brand=header.querySelector('strong')
 brand.replaceChildren(node('span','','SEKIRO'),document.createTextNode('  CG STUDIO'))
 brand.prepend(node('i','studioMark'))
 $('status').setAttribute('role','status')
 const help=action('快捷键',api.help,'studioHelp')
 header.append(help)
 const observer=new MutationObserver(()=>$('status').title=$('status').textContent)
 observer.observe($('status'),{childList:true})
 const mode=$('viewInfo')
 const sync=()=>{
  const free=api.view.free,light=api.view.lightEdit?.active,path=api.view.pathEditing,two=$('twoPointPanel')&&!$('twoPointPanel').hidden
  const scene=api.view.sceneMode&&!$('sceneTransformPanel')?.hidden
  const name=light?'方向光编辑':path?'路径运镜':two?'两点运镜':scene&&free?'场景变换':free&&api.view.editTarget?'自由观察 · 编辑当前帧':free?'自由观察 · 未写入镜头':'镜头预览'
  mode.dataset.label=name
  view.dataset.mode=free?'free':'shot'
  for(const id of ['moveCamera','rotateCamera','moveFocus','recordView'])$(id).hidden=!free||!!light||!!path||!!two
  $('lensMore').hidden=!free
  $('cameraView').classList.toggle('active',!free);$('freeView').classList.toggle('active',free)
  $('viewHint').hidden=!free
  $('curveTab').classList.toggle('active',!$('curvePanel').hidden)
 }
 let prior
 return ()=>{
  const v=api.view
  const signature=[v.free,v.editTarget,v.lightEdit?.active,v.pathEditing,v.sceneMode,$('sceneTransformPanel')?.hidden,$('twoPointPanel')?.hidden,$('curvePanel').hidden].join('/')
  if(signature!==prior){prior=signature;sync()}
  const text=api.cut().name+'　|　'+api.project().map+'　|　'+mode.dataset.label
  if(mode.textContent!==text)mode.textContent=text
 }
}

function initLibrary(api,posters){
 const names=['分镜','场景','素材库'],tabs=$('libraryTabs'),library=$('library')
 const roots=['cuts','actors','assets'].map($)
 tabs.replaceChildren()
 const panels=roots.map((root,i)=>{
  const title=root.previousElementSibling,wrap=node('section','bankSection')
  title.firstChild.textContent=['分镜列表','角色实例','工程素材'][i]
  title.insertBefore(node('span','spacer'),title.children[0])
  library.append(wrap);wrap.append(title,root)
  const tab=action(names[i],()=>show(i),'bankTab'+i)
  tabs.append(tab)
  return wrap
 })
 const pin=action('',()=>{posters.pin();api.status('已将当前镜头帧设为本次会话的封面')},'pinShot')
 pin.title='将当前帧设为分镜封面 · 仅本次会话';icon(pin,'pin')
 const refresh=action('↻',()=>{posters.refresh(true);api.status('正在更新分镜缩略图')},'refreshShots')
 refresh.title='更新全部分镜缩略图'
 $('newCut').before(pin,refresh)
 $('deleteActor').before(action('＋',()=>$('addActor').click()))
 $('libraryTab').textContent='动作库'
 const filter=node('input','bankFilter');filter.placeholder='搜索动作或素材';filter.type='search'
 $('assets').before(filter)
 const only=action('仅看本镜',()=>{only.classList.toggle('active');update()},'onlyHere')
 $('actors').before(only)
 let lastCut
 function follow(){
  const root=$('cuts'),current=root.querySelector('.active')
  if(!current||lastCut===current.dataset.cutId||!root.clientHeight)return
  lastCut=current.dataset.cutId
  const r=root.getBoundingClientRect(),b=current.getBoundingClientRect()
  if(b.top<r.top||b.bottom>r.bottom)root.scrollTop+=b.top-r.top-(r.height-b.height)/2
 }
 function show(i){
  panels.forEach((panel,j)=>{panel.hidden=i!==j;tabs.children[j].classList.toggle('active',i===j);tabs.children[j].setAttribute('aria-pressed',j===i)})
 }
 function update(){
  follow()
  const c=api.cut(),p=api.project()
  Array.from($('assets').children).forEach(a=>a.hidden=!a.textContent.toLowerCase().includes(filter.value.trim().toLowerCase()))
  const actors=p.actors.filter(a=>!a.helper)
  Array.from($('actors').querySelectorAll('button.item')).forEach((b,i)=>{
   const a=actors[i],present=!!c.actors[a.id]
   b.hidden=only.classList.contains('active')&&!present
   b.classList.toggle('present',present)
   b.replaceChildren(node('strong','',a.label),node('small','',(present?'本镜出场':'其他分镜')+' · '+a.resourceName))
  })
 }
 filter.oninput=update
 show(0);api.tab=i=>{show(i);follow()}
 tabs.children[0].onclick=()=>api.tab(0)
 return update
}

export function createStudioUI(api){
 const css=node('link');css.rel='stylesheet';css.href='./studio.css';document.head.append(css)
 const posters=createPreviews(api)
 const library=initLibrary(api,posters),mode=initMenus(api)
 const inspector=initInspector(api)
 const workbench=mountWorkbench(api)
 let previous=''
 function sync(){
  mode()
  const f=Math.round(api.frame()),items=api.items(),c=api.cut()
  const action=keyAction(c,items,f)
  if(action!==previous||!$('addKey').dataset.ready){
   previous=action
   const key=$('addKey')
   key.dataset.ready='1';key.disabled=!action
   key.textContent=action?'◆ '+action+'关键帧':'◆ 关键帧'
   key.title=action?'在播放头记录'+action:'请选中播放头处的动作、相机或焦点'
  }
  inspector.frame(f);workbench.sync()
 }
 return {
  reset:()=>posters.reset(),refresh:all=>posters.refresh(all),mode(){mode();workbench.sync()},sync,
  render(){posters.render(api.project());workbench.shots();library();inspector.render();workbench.render();sync()}
 }
}

function initInspector(api){
 const box=$('properties'),aside=$('inspector'),head=aside.querySelector('.panelTitle')
 const open=new Map()
 const title=node('strong'),scope=node('span','scope')
 head.replaceChildren(title,scope)
 let previous='',inputs=[],current,frameLabel
 const labels={camera:'相机',none:'分镜',actor:'角色',focus:'焦点',event:'事件',light:'角色灯光',subtitle:'字幕'}
 function remember(panel,key,expanded){
  panel.open=open.get(key)??expanded
  panel.addEventListener('toggle',()=>{if(panel.isConnected)open.set(key,panel.open)})
 }
 function render(){
  inputs=[];frameLabel=null
  const s=api.selected(),c=api.cut(),items=api.items(),a=api.project().actors.find(a=>a.id===s.id)
  const kind=items.length>1?'multi':s.kind
  const label=kind==='multi'?'多选':kind==='event'?(c.events.find(e=>e.id===s.id)?.kind==='sound'?'声音':'特效'):labels[kind]||'属性'
  title.textContent=label+'属性'
  const identity=[c.id,kind,s.id,s.clipId].join('/')
  if(identity!==previous)aside.scrollTop=0
  previous=identity
  if($('selection').textContent.startsWith('选中：'))$('selection').textContent='选中  /  '+(kind==='actor'?a?.label:kind==='multi'?items.length+' 个片段':label)
  $('selection').dataset.kind=kind
  const groups=new Map(),ordered=[],children=[...box.children]
  let group
  function section(name,expanded=false){
   if(!groups.has(name)){
    const d=node('details','studioGroup'),body=node('div','sectionBody')
    d.append(node('summary','',name),body)
    remember(d,kind+name,expanded)
    groups.set(name,body);ordered.push(d)
   }
   group=groups.get(name)
   return group
  }
  if(kind==='actor'&&c.actors[s.id]){
   const parent=section('当前帧变换',true)
   frameLabel=node('div','hint');parent.append(frameLabel)
   for(const prop of ['offset','rotation']){
    const row=node('div','row3')
    parent.append(node('div','hint',prop==='offset'?'位置偏移（米）':'旋转（度）'),row)
    const fields=[]
    for(const axis of ['X','Y','Z']){
     const l=node('label','field',axis),input=node('input')
     input.type='number';input.step=prop==='offset'?'.01':'1'
     input.dataset.actorKey=prop
     input.onchange=()=>{
      const pose=actorPose(actorClip(api.cut(),api.selected(),Math.round(api.frame())),Math.round(api.frame()))
      const values=prop==='offset'?[...pose.offset]:eulerFromQuaternionContinuous(pose.rotation)
      values[fields.indexOf(input)]=input.valueAsNumber
      if(!values.every(Number.isFinite)){api.status('请输入有效数值');frame(Math.round(api.frame()));return}
      api.record({[prop]:prop==='offset'?values:quaternionFromEuler(values)})
     }
     fields.push(input);l.append(input);row.append(l)
    }
    inputs.push({fields,prop})
   }
   parent.append(action('删除本帧角色变换关键帧',api.erase,'clearActorKey'))
   group=null
  }
  for(const el of children){
   if(el.dataset.group){
    section(el.dataset.group,el.dataset.expanded==='true')
    continue
   }
   if(el.matches('details')){
    remember(el,kind+(el.id||el.querySelector('summary')?.textContent),false)
    ordered.push(el);group=null;continue
   }
   if(el.id==='nativeDofPanel')section('原生景深')
   if(el.id==='nativeGparamPanel')section('环境与布光 · GPARAM')
   if(el.id==='modelOpacityPanel')section('模型透明度')
   if(el.matches('.motionFX'))section('震动与自然摇晃')
   if(group)group.append(el)
   else ordered.push(el)
  }
  if(kind==='actor'&&ordered[0]?.matches('details')&&ordered[1]?.matches('h3'))ordered.unshift(ordered.splice(1,1)[0])
  if(groups.has('相机变换')){
   const links=node('div','quickLinks')
   links.append(...ordered.splice(1,2))
   ordered.splice(1,0,links)
  }
  if(kind==='focus'&&groups.has('焦点与跟随')){
   const focus=groups.get('焦点与跟随').parentNode
   ordered.splice(ordered.indexOf(focus),1);ordered.splice(1,0,focus)
  }
  box.replaceChildren(...ordered)
  current=kind
 }
 function frame(f){
  const next=current==='multi'?'多选':current==='none'?'整个分镜':'第 '+f+' 帧'
  if(scope.textContent!==next)scope.textContent=next
  if(!inputs.length)return
  const b=actorClip(api.cut(),api.selected(),f),enabled=b&&f>=b.start&&f<=b.end
  const hasKey=enabled&&['offset','rotation'].some(k=>b.keys?.[k]?.some(pt=>pt.frame===f))
  const note=!enabled?'播放头在片段外':hasKey?'◆ 当前帧已有变换关键帧':'编辑数值会在此帧写入关键帧'
  if(frameLabel.textContent!==note)frameLabel.textContent=note
  $('clearActorKey').disabled=!hasKey
  const pose=b&&actorPose(b,f)
  for(const {fields,prop}of inputs){
   const row=pose&&(prop==='rotation'?eulerFromQuaternionContinuous(pose.rotation):pose.offset)
   fields.forEach((input,i)=>{
    input.disabled=!enabled
    if(input!==document.activeElement)input.value=row?Number(row[i].toFixed(5)):''
   })
  }
 }
 return {render,frame}
}
