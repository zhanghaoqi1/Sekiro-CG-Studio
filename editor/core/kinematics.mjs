import {Matrix4,Vector3,Quaternion} from 'three';
export function canonicalBone(name){return name.replace(/^c\d{4}(?:_\d{4})?(?:_|$)/i,'').toLowerCase()||'$root'}
export function meshBoneMap(modelNames,animationNames){const lookup=new Map(animationNames.map((s,i)=>[canonicalBone(s),i]));return modelNames.map(s=>lookup.get(canonicalBone(s))??-1)}
// Reflect only at the renderer boundary; project and native export stay in game space.
export const gamePosition=([x,y,z])=>[x,y,-z];
// Project cameras already use -Z forward / +Y up (native -Y/+Z was adapted at import).
// Reflection changes handedness: reflect the world basis AND flip camera local X/Z.
// S R S * Ry(pi); also its own inverse for recording a viewport camera.
export const gameRotation=([x,y,z,w])=>[-z,w,-x,y];
const modelBindings=new WeakMap();
export function modelWorldMatrices(meta,animationNames,worlds){let cached=modelBindings.get(meta);if(!cached||cached.names!==animationNames){const bind=meta.bindWorld.map(a=>new Matrix4().fromArray(a.flat()).transpose());cached={names:animationNames,map:meshBoneMap(meta.boneNames,animationNames),bind,local:bind.map((m,i)=>meta.boneParents[i]>=0?bind[meta.boneParents[i]].clone().invert().multiply(m):m)};modelBindings.set(meta,cached)}const {map,bind,local}=cached,out=new Array(map.length),visiting=new Set();function at(i){if(out[i])return out[i];if(visiting.has(i))throw Error('模型骨架循环');visiting.add(i);const parent=meta.boneParents[i];let m;if(map[i]>=0)m=worlds[map[i]].clone();else if(parent>=0)m=at(parent).clone().multiply(local[i]);else m=bind[i].clone();visiting.delete(i);return out[i]=m}for(let i=0;i<map.length;i++)at(i);return out}
export function worldMatrices(skeleton,pose){const n=skeleton.parents.length,out=new Array(n),visiting=new Set();function at(i){if(out[i])return out[i];if(visiting.has(i))throw Error('骨架循环');visiting.add(i);const v=Array.from(pose.slice(i*10,i*10+10));const m=new Matrix4().compose(new Vector3(...v.slice(0,3)),new Quaternion(...v.slice(3,7)),new Vector3(...v.slice(7,10)));if(skeleton.parents[i]>=0)m.premultiply(at(skeleton.parents[i]));visiting.delete(i);return out[i]=m}for(let i=0;i<n;i++)at(i);return out}
