import * as T from 'three';
import {gamePosition} from './core/kinematics.mjs';
import {pathControlPosition} from './core/camera-path.mjs';

// All data remains in game world space. Only these boundary helpers reflect Z.
export function pathScenePosition(position,origin=[0,0,0]){return new T.Vector3(...gamePosition(position.map((v,i)=>v-(origin[i]||0))))}
export function pathWorldPosition(position,origin=[0,0,0]){return gamePosition(position.toArray()).map((v,i)=>v+(origin[i]||0))}
export function pathControlWorld(path,selection){
 const point=path?.points?.find(p=>p.id===selection?.pointId);if(!point)return null;
 return pathControlPosition(path,selection);
}

export class CameraPathView{
 constructor(scene){this.group=new T.Group();scene.add(this.group);this.markers=[];this.sphere=new T.SphereGeometry(1,12,8);this.anchorMaterial=new T.MeshBasicMaterial({color:0xffc46b,depthTest:false});this.handleMaterial=new T.MeshBasicMaterial({color:0x76d6ff,depthTest:false});this.selectedMaterial=new T.MeshBasicMaterial({color:0xffffff,depthTest:false});this.links=new T.LineSegments(new T.BufferGeometry(),new T.LineBasicMaterial({color:0x76d6ff,transparent:true,opacity:.7,depthTest:false}));this.links.renderOrder=11;this.group.add(this.links)}
 update(path,origin,selection,visible){
  this.group.visible=!!visible;if(!visible)return;
  const descriptors=[],links=[];
  for(const [index,point] of (path?.points||[]).entries()){const anchor=pathScenePosition(point.position,origin);descriptors.push({selection:{pointId:point.id,handle:'position'},position:anchor});
   if(point.mode!=='linear')for(const handle of ['in','out']){if((handle==='in'&&index===0)||(handle==='out'&&index===path.points.length-1))continue;const selection={pointId:point.id,handle},position=pathScenePosition(pathControlWorld(path,selection),origin);descriptors.push({selection,position});links.push(...anchor.toArray(),...position.toArray())}
  }
  while(this.markers.length>descriptors.length)this.markers.pop().removeFromParent();
  descriptors.forEach((descriptor,i)=>{let marker=this.markers[i];if(!marker){marker=new T.Mesh(this.sphere,this.anchorMaterial);marker.renderOrder=12;this.group.add(marker);this.markers.push(marker)}marker.userData.pathSelection=descriptor.selection;marker.position.copy(descriptor.position);marker.material=selection?.pointId===descriptor.selection.pointId&&selection?.handle===descriptor.selection.handle?this.selectedMaterial:descriptor.selection.handle==='position'?this.anchorMaterial:this.handleMaterial});
  this.links.geometry.dispose();this.links.geometry=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(links,3));
 }
 scale(camera,height){for(const marker of this.markers){const radius=Math.max(.001,camera.position.distanceTo(marker.position)*Math.tan(T.MathUtils.degToRad(camera.fov/2))*2/Math.max(height,1)*(marker.userData.pathSelection.handle==='position'?7:5));marker.scale.setScalar(radius)}}
 pick(ray){return ray.intersectObjects(this.markers,false)[0]?.object.userData.pathSelection||null}
}
