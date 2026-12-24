import {resolveActorClip,actionVisible} from './action-retiming.mjs';
import {Matrix4,Quaternion,Vector3,Box3} from 'three';
import {evaluateActor,evaluateCamera} from './evaluate.mjs';
import {worldMatrices,canonicalBone} from './kinematics.mjs';

// All geometry here remains in project/game space. Reflect only in the viewport.
const vec=a=>new Vector3(...a);
function finiteVector(a,n=3){return (Array.isArray(a)||ArrayBuffer.isView(a))&&a.length===n&&Array.from(a).every(Number.isFinite)}
function frameCheck(cut,frame){if(!Number.isFinite(frame)||frame<0||frame>cut.duration)throw Error('镜头采样帧超出分镜范围')}
function boxResult(box){return {min:box.min.toArray(),max:box.max.toArray()}}
function corners(bounds){return Array.from({length:8},(_,n)=>vec(bounds.min.map((v,i)=>n&(1<<i)?bounds.max[i]:v)))}

export function resolveActorSubject(project,cut,{actorId,frame,region='upper',boneIndex=null,heightHint=1.7}={}){
 frameCheck(cut,frame);
 if(!['head','upper','center','full','bone'].includes(region)||region==='bone'&&boneIndex===null)throw Error('无效的角色取景区域');
 if(!Number.isFinite(heightHint)||heightHint<=0)throw Error('参考身高必须大于零');
 const actor=project.actors.find(a=>a.id===actorId),binding=resolveActorClip(cut.actors[actorId],frame,cut.duration),asset=project.assets[binding?.assetId];
 if(!actor||!binding||!asset?.skeleton)throw Error('目标角色或骨架不存在');
 if(!actionVisible(project,binding,frame)||actor.visible===false)throw Error('目标角色已隐藏');
 if(asset.previewUnavailable||binding.previewUnavailable||actor.previewUnavailable)throw Error('目标角色姿态预览不可用');
 const sk=asset.skeleton,n=sk.names.length,data=asset.poseData||asset.animation?.samples;
 if(asset.animation&&!data)throw Error('目标动作姿态数据尚未载入，不能用参考姿态代替');
 if(data&&data.length<n*10*(asset.animation?.frames||1))throw Error('目标动作姿态数据不完整');
 if(boneIndex!==null&&(!Number.isInteger(boneIndex)||boneIndex<0||boneIndex>=n))throw Error('目标骨骼索引越界');
 const pose=evaluateActor(project,cut,actor,frame);
 if(pose.some(v=>!Number.isFinite(v)))throw Error('目标动作姿态数据无效');
 const worlds=worldMatrices(sk,pose),points=worlds.map(m=>new Vector3().setFromMatrixPosition(m));
 if(points.some(p=>!finiteVector(p.toArray())))throw Error('角色世界姿态无效');
 const names=sk.names.map(s=>canonicalBone(s).replace(/[^a-z0-9]/g,''));
 const find=pattern=>names.findIndex(s=>pattern.test(s));
 const head=find(/^(?:.*?)(?:head|skull)(?:\d+)?$/),neck=find(/neck(?:\d+)?$/),pelvis=find(/(?:pelvis|hips|hip|waist)$/);
 const warnings=[],root=sk.parents.indexOf(-1),box=new Box3().setFromPoints(points),size=box.getSize(new Vector3());
 let h=size.y;
 if(h<1e-5){h=heightHint;box.max.y=box.min.y+h;warnings.push(`骨架没有可测量身高，使用参考身高 ${heightHint} 米；请检查构图。`)}
 else if(head<0)warnings.push('未识别头颈命名，按实际骨架世界包围盒估计区域；请检查非人形角色构图。');
 // Bone origins omit the surface envelope. Add a modest body-relative safety shell.
 const padding=h*.10;
 box.min.x-=Math.max(padding,size.x*.05);box.max.x+=Math.max(padding,size.x*.05);
 box.min.z-=Math.max(padding,size.z*.05);box.max.z+=Math.max(padding,size.z*.05);
 box.min.y-=h*.03;box.max.y+=padding;
 const full=box.clone(),base=full.min.y,top=full.max.y,span=top-base;
 let chosen=boneIndex,point;
 if(boneIndex!==null){point=points[boneIndex].clone();box.min.copy(point).addScalar(-h*.10);box.max.copy(point).addScalar(h*.10)}
 else if(region==='head'){
  chosen=head>=0?head:neck>=0?neck:null;
  point=chosen!==null?points[chosen].clone():new Vector3((box.min.x+box.max.x)/2,base+span*.9,(box.min.z+box.max.z)/2);
  box.min.copy(point).add(new Vector3(-h*.16,-h*.15,-h*.16));box.max.copy(point).add(new Vector3(h*.16,h*.18,h*.16));
 }else{
  if(region==='upper')box.min.y=pelvis>=0?Math.max(base,Math.min(points[pelvis].y,base+span*.6)):base+span*.42;
  if(region==='center'){box.min.y=base+span*.25;box.max.y=base+span*.8;chosen=pelvis>=0?pelvis:null}
  point=box.getCenter(new Vector3());
 }
 const forward=root>=0?new Vector3(0,0,1).transformDirection(worlds[root]):new Vector3(0,0,1);
 if(root<0)warnings.push('未找到骨架根节点，朝向使用世界 +Z。');
 return {point:point.toArray(),bounds:boxResult(box),forward:forward.toArray(),warnings,boneIndex:chosen};
}

export function aimCameraRotation(position,target){
 if(!finiteVector(position)||!finiteVector(target))throw Error('镜头位置和目标必须是有限三维坐标');
 const eye=vec(position),focus=vec(target);
 if(eye.distanceToSquared(focus)<1e-16)throw Error('镜头位置不能与瞄准目标重合');
 // Choose a nonparallel up vector at the poles instead of allowing lookAt to
 // perturb the sightline. The selected target stays exactly on the optical axis.
 const sight=focus.clone().sub(eye).normalize(),up=Math.abs(sight.y)>.999999?new Vector3(0,0,1):new Vector3(0,1,0);
 return new Quaternion().setFromRotationMatrix(new Matrix4().lookAt(eye,focus,up)).normalize().toArray();
}

export function createShotPreset(project,cut,{actorIds,frame,preset='full',direction='current',fovH=50,aspect=16/9,margin=.15,distanceScale=1,heightHint=1.7}={}){
 frameCheck(cut,frame);
 if(!Array.isArray(actorIds)||!actorIds.length||new Set(actorIds).size!==actorIds.length)throw Error('请选择不重复的目标角色');
 if(!['full','medium','close','two'].includes(preset)||!['current','front','left','right','back'].includes(direction))throw Error('无效的取景预设或方向');
 if(preset==='two'&&actorIds.length!==2)throw Error('双人取景需要两名角色');
 if(!Number.isFinite(fovH)||fovH<=0||fovH>=179||!Number.isFinite(aspect)||aspect<=0||!Number.isFinite(margin)||margin<0||margin>=.9||!Number.isFinite(distanceScale)||distanceScale<=0)throw Error('视角、画幅、留白或距离无效');
 const region={full:'full',two:'full',medium:'upper',close:'head'}[preset],subjects=actorIds.map(actorId=>resolveActorSubject(project,cut,{actorId,frame,region,heightHint})),warnings=[...new Set(subjects.flatMap(s=>s.warnings))];
 const points=subjects.flatMap(s=>corners(s.bounds)),box=new Box3().setFromPoints(points),focus=box.getCenter(new Vector3()),current=evaluateCamera(cut,frame);
 let forward;
 if(direction==='current'){
  if(!finiteVector(current.rotation,4)||Math.hypot(...current.rotation)<1e-10)throw Error('当前镜头旋转无效');
  forward=new Vector3(0,0,-1).applyQuaternion(new Quaternion(...current.rotation).normalize());
 }else{
  // Skeleton root +Z is a convention, never an inferred humanoid bone index.
  const facing=vec(subjects[0].forward);facing.y=0;
  if(facing.lengthSq()<1e-10){facing.set(0,0,1);warnings.push('根节点朝向接近垂直，使用世界 +Z 参考方向。')}
  facing.normalize();
  const right=new Vector3().crossVectors(new Vector3(0,1,0),facing).normalize();
  const outward={front:facing,back:facing.clone().negate(),left:right.clone().negate(),right}[direction];
  forward=outward.clone().negate();warnings.push('前后左右按首个角色根节点的局部 +Z 约定；若模型正面不同，请使用当前视角。');
 }
 const rotation=aimCameraRotation(focus.clone().sub(forward).toArray(),focus.toArray()),q=new Quaternion(...rotation),right=new Vector3(1,0,0).applyQuaternion(q),up=new Vector3(0,1,0).applyQuaternion(q),tanH=Math.tan(fovH*Math.PI/360)*(1-margin),tanV=tanH/aspect;
 let distance=.1;
 for(const p of points){const v=p.clone().sub(focus),depth=v.dot(forward);distance=Math.max(distance,Math.abs(v.dot(right))/tanH-depth,Math.abs(v.dot(up))/tanV-depth,.1-depth)}
 if(distanceScale<1)warnings.push('距离倍率小于 1 时按完整容纳目标的最近距离限制。');
 distance*=Math.max(1,distanceScale);
 return {position:focus.clone().addScaledVector(forward,-distance-1e-6).toArray(),rotation,focus:focus.toArray(),fovH,warnings};
}
