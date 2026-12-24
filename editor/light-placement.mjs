import * as T from 'three'
import {findLight,lightAngles,lightVector} from './core/light-direction.mjs'
import {setNativeGparamValue} from './core/native-gparam.mjs'
import {gamePosition} from './core/kinematics.mjs'

const $=id=>document.getElementById(id)
function write(project,cid,id,index,enable,angle,color){
 const c=project.cuts.find(x=>x.id===cid),data=c&&findLight(project,c,id,index)
 if(!data)throw Error('找不到当前灯光，请重新选择')
 const key=color?data.group.fields.filter(f=>f.name==='DiffColor')[index]?.key:enable?data.enableKey:data.angleKey,value=color|| (enable?!data.enabled:angle)
 if(key===undefined)throw Error('此灯没有独立开关')
 if(id)data.config.values[key]=value
 else c.nativeGparam=setNativeGparamValue(c.nativeGparam,project.nativeGparam,data.group.key,key,value)
}
export class LightPlacement{
 constructor(view,ctx){
  this.v=view;this.ctx=ctx;this.radius=2.6;this.index=1;this.center=new T.Vector3()
  this.root=new T.Group();this.root.visible=false;view.scene.add(this.root)
  this.lamps=Array.from({length:4},(_,i)=>{
   const marker=new T.Mesh(new T.SphereGeometry(.105,20,12),new T.MeshBasicMaterial({depthTest:false,depthWrite:false}))
   marker.renderOrder=23;marker.userData.lamp=i
   const line=new T.ArrowHelper(new T.Vector3(0,-1,0),new T.Vector3(),1,0xffca66,.16,.08)
   for(const part of [line.line,line.cone]){part.material.depthTest=false;part.material.depthWrite=false;part.renderOrder=21}
   this.root.add(marker,line);return {marker,line}
  })
  const ring=new T.Mesh(new T.TorusGeometry(.18,.013,8,40),new T.MeshBasicMaterial({color:0xffe28b,depthTest:false,depthWrite:false}))
  ring.renderOrder=24;this.root.add(ring);this.ring=ring
  this.uniforms={dir:{value:new T.Vector3()},color:{value:new T.Color(0)},power:{value:0}}
  this.materials=new Map()
  $('lightPlacement').onclick=ctx.guard(()=>this.active?this.close():this.open())
  $('sceneTransform').addEventListener('click',()=>this.close(),true)
  const changeColor=patch=>this.ctx.edit(p=>write(p,this.cid,this.id,this.index,false,null,{...this.data.color,...patch}))
  $('lightTint').onchange=ctx.guard(()=>{const [X,Y,Z]=$('lightTint').value.slice(1).match(/../g).map(h=>parseInt(h,16)/255);changeColor({X,Y,Z})})
  $('lightPower').onchange=ctx.guard(()=>{if($('lightPower').reportValidity())changeColor({W:$('lightPower').valueAsNumber})})
  $('lightClose').onclick=()=>this.close()
  $('lightScope').onchange=e=>this.bind(e.target.value)
  $('lightSlot').onchange=e=>this.switchTo(+e.target.value)
  $('lightEnable').onclick=ctx.guard(()=>ctx.edit(p=>write(p,this.cid,this.id,this.index,true)))
  $('lightFrame').onclick=()=>this.frameSubject()
  view.renderer.domElement.addEventListener('pointerdown',e=>{
   if(!this.active||e.button!==0||view.gizmo.axis||view.dragging)return
   const rect=view.renderer.domElement.getBoundingClientRect(),ray=new T.Raycaster()
   ray.setFromCamera(new T.Vector2(2*(e.clientX-rect.left)/rect.width-1,1-2*(e.clientY-rect.top)/rect.height),view.freeCamera)
   const hit=ray.intersectObjects(this.lamps.map(l=>l.marker),false)[0]
   if(hit){e.preventDefault();e.stopImmediatePropagation();this.switchTo(hit.object.userData.lamp)}
  },true)
  window.addEventListener('keydown',e=>{if(this.active&&e.key==='Escape'&&!$('modal').open){e.preventDefault();this.close()}},true)
  window.addEventListener('blur',()=>{if(this.drag)this.close()})
 }
 open(){
  const {p,cut,selected,frame}=this.ctx,project=p(),c=cut(),s=selected()
  if(!findLight(project,c,null,1))throw Error('请先在「环境与布光」读取包含场景灯光的 GPARAM')
  const clip=(c.actorLights||[]).find(x=>s.kind==='light'?x.id===s.id:s.kind==='actor'&&x.actorId===s.id&&x.start<=frame()&&frame()<x.start+x.duration)
  if(s.kind==='actor'&&!clip)throw Error('这个角色当前没有灯光词条。请先点击「＋ 角色灯光」，或选择相机后编辑场景灯光。')
  this.ctx.prepare();this.v.select(null);this.v.setFree(true)
  $('cameraView').classList.remove('active');$('freeView').classList.add('active')
  this.cid=c.id;this.active=true;this.root.visible=true;this.v.editTarget='light'
  $('lightPlacement').classList.add('active');$('lightHUD').hidden=false
  const scope=$('lightScope');scope.replaceChildren(new Option('场景灯光',''))
  for(const x of c.actorLights||[]){
   const a=project.actors.find(a=>a.id===x.actorId)
   scope.add(new Option((a?.resourceName||x.label)+' · '+x.start+'–'+(x.start+x.duration-1)+' 帧',x.id))
  }
  this.bind(clip?.id||'');this.v.gizmo.attach(this.v.proxy)
  const screen=this.center.clone().project(this.v.freeCamera)
  if(Math.max(Math.abs(screen.x),Math.abs(screen.y),Math.abs(screen.z))>1||this.center.distanceTo(this.v.freeCamera.position)>18)this.frameSubject()
 }
 bind(id){
  if(!this.active)return
  this.id=id;$('lightScope').value=id
  const clip=this.ctx.cut().actorLights?.find(x=>x.id===id)
  this.ctx.seek(clip);this.scopeDirty=true
  this.switchTo(this.index)
 }
 switchTo(i){this.index=i;this.scopeDirty=true;$('lightSlot').value=i;this.v.gizmo.axis=null;this.sync()}
 close(){
  if(!this.active)return
  this.active=false;this.root.visible=false;this.resetMaterials()
  $('lightHUD').hidden=true;$('lightPlacement').classList.remove('active')
  if(this.drag){this.drag=null;this.v.dragging=false;this.v.gizmo.dragging=false;this.v.controls.enabled=this.v.free}
  if(this.v.editTarget==='light'){this.v.editTarget=null;this.v.gizmo.detach()}
 }
 begin(){
  if(!this.active)return
  this.ctx.pause();this.v.fly.stop()
  this.drag={center:this.center.clone(),angle:this.data.angle,initial:this.v.proxy.position.clone(),camera:this.data.follow?this.v.camera.quaternion.clone():null}
 }
 end(){
  const d=this.drag;this.drag=null
  if(!d||!this.active||d.initial.distanceToSquared(this.v.proxy.position)<1e-10)return
  const angle=lightAngles(this.v.proxy.position.clone().sub(d.center),d.angle,d.camera)
  try{this.ctx.edit(p=>write(p,this.cid,this.id,this.index,false,angle))}catch(e){this.ctx.error(e)}
 }
 frameSubject(){
  const v=this.v,dir=v.freeCamera.position.clone().sub(v.controls.target)
  if(dir.lengthSq()<.001)dir.set(1,.6,1)
  v.controls.target.copy(this.center);v.freeCamera.position.copy(this.center).addScaledVector(dir.normalize(),this.radius/Math.sin(T.MathUtils.degToRad(v.freeCamera.fov*.5))*1.2)
  v.controls.update()
 }
 resetMaterials(){
  for(const [mesh,old] of this.materials){mesh.material.dispose();mesh.material=old}
  this.materials.clear();this.scope=null
 }
 // Approximate the selected source on the relevant meshes without illuminating other actors.
 preview(owner,data,dir){
  if(this.scope!==owner){
   this.resetMaterials();this.scope=owner
   const apply=mesh=>{
    if(!mesh?.material?.isMeshStandardMaterial||this.materials.has(mesh))return
    this.materials.set(mesh,mesh.material);mesh.material=mesh.material.clone()
    mesh.material.onBeforeCompile=shader=>{
     Object.assign(shader.uniforms,{cgLightDir:this.uniforms.dir,cgLightColor:this.uniforms.color,cgLightPower:this.uniforms.power})
     shader.fragmentShader='uniform vec3 cgLightDir; uniform vec3 cgLightColor; uniform float cgLightPower;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',
      'outgoingLight += diffuseColor.rgb * cgLightColor * cgLightPower * max(0.,dot(normal,mat3(viewMatrix)*cgLightDir));\n#include <opaque_fragment>')
    }
   }
   for(const [id,g] of this.v.groups)if(!owner||owner===id)for(const part of g.userData.parts)apply(part.mesh)
   if(!owner)this.v.ground?.traverse(apply)
  }
  const u=this.uniforms,rgb=data.color
  u.dir.value.copy(dir);u.color.value.setRGB(rgb.X,rgb.Y,rgb.Z);u.power.value=data.enabled?Math.min(5,Math.max(0,rgb.W))*.32:0
 }
 sync(){
  if(!this.active)return
  const v=this.v,p=this.ctx.p(),c=this.ctx.cut()
  if(!v.free||v.editTarget!=='light'||this.cid!==c.id||v.pathEditing)return this.close()
  const data=findLight(p,c,this.id,this.index)
  if(!data)return this.close()
  this.data=data
  const owner=data.config.actorId||'',d=this.drag
  const actor=v.groups.get(owner)?.userData,sk=actor?.asset?.skeleton
  const idx=sk?.names.findIndex(s=>/(?:^|_)(?:spine2|chest|spine1|neck)$/i.test(s))
  const m=actor?.worlds?.[idx]||actor?.worlds?.[0]
  if(d)this.center.copy(d.center)
  else if(m)this.center.fromArray(gamePosition(new T.Vector3().setFromMatrixPosition(m).sub(v.origin).toArray()))
  else this.center.copy(v.target.position)
  for(let i=0;i<4;i++){
   const active=this.index===i,light=active?data:findLight(p,c,this.id,i)
   if(!light){this.lamps[i].marker.visible=this.lamps[i].line.visible=false;continue}
   const {marker,line}=this.lamps[i],color=light.color
   const angle=active&&d?lightAngles(v.proxy.position.clone().sub(d.center),d.angle,d.camera):light.angle
   const dir=lightVector(angle,light.follow?v.camera.quaternion:null)
   const length=active&&d?Math.max(.01,v.proxy.position.distanceTo(this.center)):this.radius*(.55+i*.15)
   marker.position.copy(this.center).addScaledVector(dir,length)
   marker.material.color.setRGB(color.X,color.Y,color.Z)
   if(!light.enabled||marker.material.color.getHex()===0)marker.material.color.setHex(0x70818c)
   line.position.copy(marker.position);line.setLength(length,Math.min(length*.2,.24),.13)
   line.setDirection(dir.clone().negate());line.setColor(active?0xffce6b:0x778a91)
   if(active){
    const hex='#'+[color.X,color.Y,color.Z].map(x=>Math.round(255*Math.min(1,Math.max(0,x))).toString(16).padStart(2,'0')).join('')
    if((this.scopeDirty||document.activeElement!==$('lightTint'))&&$('lightTint').value!==hex)$('lightTint').value=hex
    if((this.scopeDirty||document.activeElement!==$('lightPower'))&&$('lightPower').valueAsNumber!==color.W)$('lightPower').value=color.W
    this.scopeDirty=false
    if(!d)v.proxy.position.copy(marker.position)
    this.ring.position.copy(marker.position);this.ring.quaternion.copy(v.freeCamera.quaternion)
    const toggle=$('lightEnable');toggle.hidden=light.enableKey===undefined;const toggleLabel=light.enabled?'关闭此灯':'启用此灯';if(toggle.textContent!==toggleLabel)toggle.textContent=toggleLabel
    const outside=owner&&(this.ctx.frame()<data.config.start||this.ctx.frame()>=data.config.start+data.config.duration)
    const msg='俯仰 '+T.MathUtils.radToDeg(angle.X).toFixed(1)+'° · 水平 '+T.MathUtils.radToDeg(angle.Y).toFixed(1)+'°'+(light.follow?' · 随镜头':'')+(!light.enabled?' · 未开启':'')+(outside?' · 当前帧在词条外':'')+(owner&&!m?' · 以焦点代替角色中心':'')
    if($('lightReadout').textContent!==msg)$('lightReadout').textContent=msg
    this.preview(owner,light,dir);if(outside)this.uniforms.power.value=0
   }
  }
 }
}
