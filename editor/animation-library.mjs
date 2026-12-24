import {canonicalBone} from './core/kinematics.mjs';
const pathKey=path=>String(path||'').replaceAll('\\','/').toLowerCase();
const isBank=path=>/\.anibnd(?:\.dcx)?$/i.test(path||'');
// The selected bank belongs to the actor, independent of the current action clip.
export function createAnimationLibrary({inspect,pick,settings=async()=>({})}){
 const scans=new Map();
 return {async open({project,actor,binding,change=false}={}){
  let bank;
  if(!change&&actor){
   bank=[actor.animationBank,project?.assets[actor.assetId]?.source,project?.assets[binding?.assetId]?.source].find(isBank);
   if(!bank){
    const config=await settings();
    const character=[project?.assets[actor.assetId]?.character,actor.resourceName].map(v=>String(v||'').match(/^c\d{4}(?=_|$)/i)?.[0]).find(Boolean);
    if(config?.gameDirectory&&character)bank=config.gameDirectory.replace(/[\\/]$/,'')+'/chr/'+character+'.anibnd.dcx';
   }
  }
  if(!bank)bank=await pick({purpose:actor?'replaceAnimation':'addActor',filters:[{name:'角色动画库',extensions:['dcx','anibnd']}]});
  if(!bank)return null;
  const key=pathKey(bank);
  try{
   if(!scans.has(key))scans.set(key,Promise.resolve().then(()=>inspect(bank)));
   const info=await scans.get(key);
   if(!Array.isArray(info?.clips))throw Error('动画库没有有效的动作列表');
   return {bank,info};
  }catch(error){scans.delete(key);return {bank,error};}
 }};
}
export function findDecodedAnimation(project,clip,bank){
 const archive=clip.archive||bank;
 return Object.values(project.assets).find(asset=>asset.member===clip.member&&pathKey(asset.source)===pathKey(archive)&&asset.animation&&!asset.previewUnavailable)||null;
}
export function assertCompatibleSkeleton(old,next){
 if(!old?.names||!next?.names||old.names.length!==next.names.length||old.names.some((n,i)=>canonicalBone(n)!==canonicalBone(next.names[i])||old.parents[i]!==next.parents[i]))throw Error('动作与目标角色骨架不匹配；请作为新角色导入');
}
