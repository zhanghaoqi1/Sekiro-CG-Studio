import {canonicalBone} from './kinematics.mjs';
import {validateActorRetiming} from './action-retiming.mjs';
import {validateNativeDof} from './native-dof.mjs';
import {validateCameraPath} from './camera-path.mjs';
import {validateRotationEuler} from './rotation-curves.mjs';
const finite=x=>Number.isFinite(x)&&Math.abs(x)<Number.MAX_SAFE_INTEGER;
export function validateTimelineClips(p,c){
 const span=x=>{if(!finite(x.start)||!finite(x.end)||x.start<0||x.end<=x.start)throw Error('词条起点不能为负，结束帧必须大于起始帧')};
 for(const key of ['baseCameraRange','baseFocusRange'])if(c.camera[key])span(c.camera[key]);
 for(const [id,b]of Object.entries(c.actors)){
  validateActorRetiming(b,c.duration);
  for(const clip of b.clips||[]){span(clip);if(!p.assets[clip.assetId]?.skeleton)throw Error('动作词条缺少骨架资产');const base=p.assets[b.assetId]?.skeleton,sk=p.assets[clip.assetId].skeleton;if(!base||base.names.length!==sk.names.length||base.names.some((n,i)=>canonicalBone(n)!==canonicalBone(sk.names[i])||base.parents[i]!==sk.parents[i]))throw Error('同一角色动作词条的骨架拓扑必须一致');if(clip.clips?.length)throw Error('动作词条不能继续嵌套')}
 }
 for(const name of ['clips','focusClips'])for(const clip of c.camera[name]||[]){
  span(clip);const cam=clip.camera||clip;validateNativeDof(cam.nativeDof);
  if(cam.keys?.rotationEuler?.length)validateRotationEuler(cam.keys.rotationEuler);
  if(cam.path)validateCameraPath(cam.path);
  if(cam.focusTarget&&!p.actors.some(a=>a.id===cam.focusTarget.actorId))throw Error('镜头词条对焦角色不存在');
 }
 return true;
}
