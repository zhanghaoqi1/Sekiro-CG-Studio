import {Quaternion,Vector3} from 'three';
import {canonicalBone,worldMatrices} from './kinematics.mjs';

// Native CGs may namespace both the root and individual helper names.
// Never infer correspondence from bone count alone.
function boneKeys(rig){
 return rig.names.map((name,i)=>{
  const key=canonicalBone(name.replace(/^bip_(?=c[0-9]{4}_)/i,''));
  return rig.parents[i]<0&&['master','$root','root'].includes(key)?'$root':key;
 });
}
export function rigOrder(from,to){
 if(!from||!to||from.names.length!==to.names.length)return null;
 const src=boneKeys(from),dst=boneKeys(to),idx=new Map(src.map((x,i)=>[x,i]));
 if(idx.size!==src.length||new Set(dst).size!==dst.length)return null;
 const order=dst.map(x=>idx.get(x));
 if(order.some(i=>i===undefined))return null;
 const reparent=[];
 for(let i=0;i<order.length;i++){
  const parent=to.parents[i],old=from.parents[order[i]];
  if((parent<0)!==(old<0))return null;
  if(parent>=0&&order[parent]!==old)reparent.push(i);
 }
 return {order,reparent};
}
export function bindRig(asset,target){
 const source=asset.sampleRig||asset.skeleton;
 const mapping=rigOrder(source,target);
 if(!mapping)throw Error('动作与目标角色骨架不匹配，未粘贴');
 asset.skeleton=structuredClone(target);
 asset.sampleRig=source;
}
const cache=new WeakMap();
export function inTargetOrder(asset,pose){
 if(!asset.sampleRig)return pose;
 let mapping=cache.get(asset);
 if(!mapping){
  mapping=rigOrder(asset.sampleRig,asset.skeleton);
  if(!mapping)throw Error('移植动作的原始骨架与目标不匹配');
  cache.set(asset,mapping);
 }
 const {order,reparent}=mapping,result=new Float64Array(pose.length);
 for(let i=0;i<order.length;i++)result.set(pose.subarray(order[i]*10,order[i]*10+10),i*10);
 if(reparent.length){
  const worlds=worldMatrices(asset.sampleRig,pose);
  for(const i of reparent){
   const m=worlds[order[asset.skeleton.parents[i]]].clone().invert().multiply(worlds[order[i]]);
   const pos=new Vector3(),rot=new Quaternion(),scale=new Vector3();
   m.decompose(pos,rot,scale);
   result.set([...pos.toArray(),...rot.normalize().toArray(),...scale.toArray()],i*10);
  }
 }
 return result;
}
