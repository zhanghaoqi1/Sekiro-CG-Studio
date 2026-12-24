import {DEFAULT_LAYOUT,clampLayout,restoreLayout,serializeLayout} from './core/layout.mjs';

export const LAYOUT_STORAGE_KEY='sekiro-cg-workspace-layout-v1';
const curveChrome=panel=>Array.from(panel.children).filter(child=>child.matches('.curveTools')||child.matches('.curveHelp')||child.matches('#curveTimeRuler'));
export function curvePanelMinimumHeight(panel){
 const win=panel.ownerDocument.defaultView;
 const chrome=curveChrome(panel).reduce((height,child)=>{
  const style=win.getComputedStyle(child);
  return height+child.offsetHeight+(parseFloat(style.marginTop)||0)+(parseFloat(style.marginBottom)||0);
 },0);
 // Panel padding 16 + border 1, graph 80 + scrollbar 14, divider 7.
 return chrome+118;
}

/** Workspace dimensions are UI preferences only; never stored in project/history. */
export class WorkspaceLayout{
 constructor({document:doc=globalThis.document,storage,storageKey=LAYOUT_STORAGE_KEY}={}){
  this.doc=doc;this.win=doc.defaultView;this.storageKey=storageKey;this.listeners=[];this.splitters=[];
  try{this.storage=storage??this.win.localStorage;this.state=restoreLayout(this.storage.getItem(storageKey))}catch{this.state={...DEFAULT_LAYOUT}}
  // Move only the previous, untouched preset. Preserve user-resized workspaces.
  const s=this.state
  if(s.leftWidth===200&&s.rightWidth===272&&s.timelineHeight===230&&s.curveHeight===240)this.state={...DEFAULT_LAYOUT}
  this.main=doc.querySelector('main');this.panel=doc.getElementById('timelinePanel');this.curve=doc.getElementById('curvePanel');this.viewport=doc.getElementById('viewport');
  this.button=doc.getElementById('previewFullscreen');this.maximized=false;
  doc.body.classList.add('workspace-resizable');
  this.addSplitter('leftWidth',this.main,doc.getElementById('viewport'));
  this.addSplitter('rightWidth',this.main,doc.getElementById('inspector'));
  this.addSplitter('timelineHeight',doc.body,this.panel);
  this.addSplitter('curveHeight',this.panel,this.curve);
  this.on(doc.getElementById('resetLayout'),'click',()=>this.reset());
  this.on(this.button,'click',()=>this.togglePreview());
  this.on(this.win,'resize',()=>{if(!this.maximized)this.apply()});
  this.on(doc,'keydown',e=>{if(e.key==='Escape'&&this.maximized){e.preventDefault();e.stopPropagation();void this.exitPreview()}},true);
  this.on(doc,'fullscreenchange',()=>{if(doc.fullscreenElement===this.viewport)this.setPreview(true);else if(this.maximized)this.setPreview(false)});
  this.observer=new this.win.ResizeObserver(()=>{if(!this.maximized)this.apply()});
  for(const element of [doc.querySelector('header'),doc.getElementById('toolbar'),doc.querySelector('footer'),this.panel.querySelector('.transport'),...curveChrome(this.curve)])if(element)this.observer.observe(element);
  this.mutations=new this.win.MutationObserver(()=>this.apply());this.mutations.observe(this.curve,{attributes:true,attributeFilter:['hidden']});
  this.apply();
 }
 on(target,type,handler,options){if(!target)return;target.addEventListener(type,handler,options);this.listeners.push(()=>target.removeEventListener(type,handler,options))}
 dimensions(){
  const box=this.main.getBoundingClientRect(),style=this.win.getComputedStyle(this.main);
  const fixed=[this.doc.querySelector('header'),this.doc.getElementById('toolbar'),this.doc.querySelector('footer')].reduce((n,e)=>n+(e?.getBoundingClientRect().height??0),0);
  return {width:box.width-parseFloat(style.paddingLeft||0)-parseFloat(style.paddingRight||0),height:this.win.innerHeight-fixed-7,transportHeight:this.panel.querySelector('.transport').getBoundingClientRect().height+2,curveMin:curvePanelMinimumHeight(this.curve),curveVisible:!this.curve.hidden};
 }
 apply(){
  if(this.maximized)return;
  this.state=clampLayout(this.state,this.dimensions());const root=this.doc.body.style;
  for(const [key,value]of Object.entries(this.state))root.setProperty('--workspace-'+key,value+'px');
  this.splitters.find(s=>s.dataset.layoutSplitter==='curveHeight').hidden=this.curve.hidden;
  for(const splitter of this.splitters)splitter.setAttribute('aria-valuenow',String(Math.round(this.state[splitter.dataset.layoutSplitter])));
  this.persist();
 }
 persist(){try{this.storage?.setItem(this.storageKey,serializeLayout(this.state))}catch{/* Private/disabled storage must not disable editing. */}}
 reset(){this.state={...DEFAULT_LAYOUT};this.apply()}
 resetDimension(key){this.state[key]=DEFAULT_LAYOUT[key];this.apply()}
 addSplitter(key,parent,before){
  const s=this.doc.createElement('div');s.className='workspace-splitter';s.dataset.layoutSplitter=key;s.tabIndex=0;
  const horizontal=key.endsWith('Width');s.setAttribute('role','separator');s.setAttribute('aria-orientation',horizontal?'vertical':'horizontal');
  const names={leftWidth:'素材库宽度',rightWidth:'属性面板宽度',timelineHeight:'时间轴高度',curveHeight:'曲线面板高度'};
  s.setAttribute('aria-label',names[key]);s.title=names[key]+'：拖动调整，双击重置；方向键微调';parent.insertBefore(s,before);this.splitters.push(s);
  this.on(s,'dblclick',()=>this.resetDimension(key));
  this.on(s,'keydown',e=>{const minus=horizontal?'ArrowLeft':'ArrowUp',plus=horizontal?'ArrowRight':'ArrowDown';if(e.key==='Home'){e.preventDefault();this.resetDimension(key)}else if(e.key===minus||e.key===plus){e.preventDefault();const direction=(key==='leftWidth'?1:-1)*(e.key===plus?1:-1);this.state[key]+=direction*(e.shiftKey?30:10);this.apply()}});
  let drag;
  this.on(s,'pointerdown',e=>{if(e.button!==0||this.maximized)return;e.preventDefault();drag={id:e.pointerId,start:horizontal?e.clientX:e.clientY,value:this.state[key]};s.setPointerCapture(e.pointerId);this.doc.body.classList.add(horizontal?'workspace-drag-width':'workspace-drag-height')});
  this.on(s,'pointermove',e=>{if(!drag||e.pointerId!==drag.id)return;this.state[key]=drag.value+((horizontal?e.clientX:e.clientY)-drag.start)*(key==='leftWidth'?1:-1);this.apply()});
  const finish=e=>{if(!drag||e.pointerId!==drag.id)return;drag=null;this.doc.body.classList.remove('workspace-drag-width','workspace-drag-height');if(s.hasPointerCapture(e.pointerId))s.releasePointerCapture(e.pointerId);this.persist()};
  this.on(s,'pointerup',finish);this.on(s,'pointercancel',finish);this.on(s,'lostpointercapture',finish);
 }
 setPreview(active){
  this.maximized=active;this.doc.body.classList.toggle('workspace-preview-maximized',active);
  if(this.button){this.button.textContent=active?'退出全屏':'预览全屏';this.button.setAttribute('aria-pressed',String(active));this.button.title=active?'Esc 退出全屏预览':'全屏预览（Esc 退出）'}
  if(!active){this.apply();this.button?.focus({preventScroll:true})}
 }
 async togglePreview(){
  if(this.maximized)return this.exitPreview();
  this.setPreview(true);
  try{await this.viewport.requestFullscreen?.()}catch{/* Electron/window policy may deny native fullscreen; in-window preview is already visible. */}
 }
 async exitPreview(){
  try{if(this.doc.fullscreenElement===this.viewport)await this.doc.exitFullscreen()}catch{/* Restore the workspace even if native exit was rejected. */}
  this.setPreview(false);
 }
 destroy(){this.observer.disconnect();this.mutations.disconnect();for(const remove of this.listeners)remove();for(const s of this.splitters)s.remove();this.doc.body.classList.remove('workspace-resizable','workspace-preview-maximized','workspace-drag-width','workspace-drag-height')}
}
export function initWorkspaceLayout(options){return new WorkspaceLayout(options)}
