import * as T from 'three'
import {renderedCamera} from './core/motion-fx.mjs'
import {gamePosition,gameRotation} from './core/kinematics.mjs'

// Reuse uploaded geometry. Never seek, change the active shot, or serialize a thumbnail.
function renderPoster(view,p,c,f,restore){
 const r=view.renderer,prior=r.getRenderTarget(),bones=view.showBones
 const helpers=[view.pathView.group,view.cameraMarker,view.cameraFrustum,view.grid,view.target,view.pathLine,view.gizmo.getHelper(),view.lightEdit?.root].filter(Boolean)
 const flags=helpers.map(o=>o.visible)
 const w=384,h=216,cam=new T.PerspectiveCamera(50,w/h,.03,3000)
 const k=renderedCamera(c,f,p.fps)
 if(k.previewUnavailable)throw Error('本镜相机不可预览')
 cam.position.fromArray(gamePosition(new T.Vector3(...k.position).sub(view.origin).toArray()))
 cam.quaternion.fromArray(gameRotation(k.rotation))
 cam.fov=T.MathUtils.radToDeg(2*Math.atan(Math.tan(T.MathUtils.degToRad(k.fovH/2))/cam.aspect))
 cam.updateProjectionMatrix()
 const target=new T.WebGLRenderTarget(w,h,{colorSpace:T.SRGBColorSpace})
 const pixels=new Uint8Array(w*h*4)
 try{
  helpers.forEach(o=>o.visible=false)
  view.showBones=false
  view.updateActors(p,c,f)
  r.setRenderTarget(target)
  r.render(view.scene,cam)
  r.readRenderTargetPixels(target,0,0,w,h,pixels)
 }finally{
  r.setRenderTarget(prior)
  target.dispose()
  helpers.forEach((o,i)=>o.visible=flags[i])
  view.showBones=bones
  view.updateActors(p,restore.cut,restore.frame)
 }
 const canvas=document.createElement('canvas')
 canvas.width=w;canvas.height=h
 const ctx=canvas.getContext('2d'),out=ctx.createImageData(w,h)
 for(let y=0;y<h;y++)out.data.set(pixels.subarray(y*w*4,(y+1)*w*4),(h-1-y)*w*4)
 ctx.putImageData(out,0,0)
 return canvas.toDataURL('image/jpeg',.87)
}
export function createPreviews(api){
 const cache=new Map(),pins=new Map(),pending=new Set()
 let timer
 const find=id=>Array.from(document.getElementById('cuts').children).find(b=>b.dataset.cutId===id)?.querySelector('img')
 function pump(){
  timer=null
  if(!pending.size)return
  const {view}=api
  if(!view.origin||api.paused()||view.dragging||view.isFlying||view.lightEdit?.active||document.hidden){schedule(450);return}
  const id=pending.values().next().value
  pending.delete(id)
  const p=api.project(),c=p.cuts.find(v=>v.id===id)
  if(c){
   const frame=Math.min(pins.get(id)??Math.floor(c.duration*.5),c.duration-1)
   try{
    const src=renderPoster(view,p,c,frame,{cut:api.cut(),frame:api.frame()})
    cache.set(id,src)
    const img=find(id)
    if(img){img.src=src;img.hidden=false;img.title='封面 · 第 '+frame+' 帧'}
   }catch(err){const img=find(id);if(img)img.parentElement.title='缩略图不可用 · '+err.message}
  }
  if(pending.size)schedule(160)
 }
 function schedule(delay=300){timer??=setTimeout(pump,delay)}
 return {
  reset(){cache.clear();pins.clear();pending.clear()},
  render(p){
   const ids=new Set()
   Array.from(document.getElementById('cuts').children).forEach((b,i)=>{
    const c=p.cuts[i],id=c.id
    ids.add(id)
    const cover=document.createElement('span'),img=document.createElement('img'),meta=document.createElement('span')
    cover.className='poster';img.alt='';img.draggable=false;img.hidden=true
    cover.append(img)
    meta.className='shotMeta'
    const title=document.createElement('strong'),sub=document.createElement('small')
    title.textContent=c.note||'分镜 '+String(i+1).padStart(2,'0')
    sub.textContent=c.name+' · '+(c.duration/p.fps).toFixed(2)+' s'
    meta.append(title,sub)
    b.replaceChildren(cover,meta)
    if(cache.has(id)){img.src=cache.get(id);img.hidden=false}
    else pending.add(id)
   })
   for(const id of cache.keys())if(!ids.has(id))cache.delete(id)
   schedule()
  },
  refresh(all=false){for(const c of all?api.project().cuts:[api.cut()])pending.add(c.id);schedule()},
  pin(){const id=api.cut().id;pins.set(id,Math.round(api.frame()));pending.add(id);schedule(1)}
 }
}
