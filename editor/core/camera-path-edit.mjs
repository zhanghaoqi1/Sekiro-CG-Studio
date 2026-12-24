import {evaluateCamera} from './evaluate.mjs';
import {validateCameraPath} from './camera-path.mjs';
export function translateCameraPath(camera,delta){if(!Array.isArray(delta)||delta.length!==3||!delta.every(Number.isFinite))throw Error('平移坐标无效');if(camera.path)for(const p of camera.path.points)p.position=p.position.map((v,i)=>v+delta[i]);}
export function bakeCameraPath(cut){const path=cut.camera.path;if(!path?.enabled)throw Error('请先启用路径');validateCameraPath(path);if(path.end>cut.duration||cut.duration>100000)throw Error('路径烘焙范围无效或超过 100000 帧');const keys=[];for(let f=0;f<=cut.duration;f++)keys.push({frame:f,value:evaluateCamera(cut,f).position,mode:'linear'});cut.camera.keys.position=keys;path.enabled=false;return keys.length;}
