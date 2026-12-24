import {Vector3} from 'three'
// A directional light has no origin. Place its handle on a sphere around the subject.
// Use pitch/yaw in game space, then reflect Z for the Three.js viewport.
export function lightVector({X,Y},camera){
 const c=Math.cos(X)
 const v=new Vector3(c*Math.sin(Y),-Math.sin(X),-c*Math.cos(Y))
 return camera?v.applyQuaternion(camera):v
}
function nearest(v,old){return v+Math.round((old-v)/(2*Math.PI))*2*Math.PI}
export function lightAngles(offset,old,camera){
 if(offset.lengthSq()<1e-10)return {...old}
 const v=offset.clone().normalize()
 if(camera)v.applyQuaternion(camera.clone().invert())
 const pitch=Math.atan2(-v.y,Math.hypot(v.x,v.z))
 const yaw=Math.hypot(v.x,v.z)<1e-7?old.Y:Math.atan2(v.x,-v.z)
 const candidates=[[pitch,yaw],[Math.PI-pitch,yaw+Math.PI]].map(([x,y])=>({X:nearest(x,old.X),Y:nearest(y,old.Y)}))
 const dist=a=>Math.hypot(a.X-old.X,a.Y-old.Y)
 return dist(candidates[1])<dist(candidates[0])?candidates[1]:candidates[0]
}
export function findLight(p,c,id,index){
 const group=p.nativeGparam?.groups.find(g=>g.selector==='Light')
 const config=id?c.actorLights?.find(x=>x.id===id):c.nativeGparam?.groups[group?.key]
 if(!group||!config)return null
 const field=name=>group.fields.filter(f=>f.name===name)[index]?.key
 const angleKey=field('Angle'),angle=config.values[angleKey]
 if(!angle)return null
 const flag=name=>group.fields.find(f=>f.name===name)?.key
 const enableKey=index>=2?flag('Enable LocalLight'+(index-1)):undefined
 return {group,config,angleKey,angle,color:config.values[field('DiffColor')],enableKey,enabled:enableKey===undefined||!!config.values[enableKey],follow:index===0&&!!config.values[flag('Light1 FollowedCamera')]}
}
