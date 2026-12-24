import {validateNativeDof} from './native-dof.mjs';
const clone=x=>structuredClone(x);
// A source row ID has meaning only within its original GPARAM. Preserve the
// destination snapshot; export allocates a new row from these explicit values.
export function transplantCameraDof(project,camera,donor){
 const d=camera.nativeDof;if(!d||!(d.mode==='override'||d.mode==='inherit'&&d.values))return;
 if(!donor?.source?.bytesBase64)throw Error('剪贴板缺少原生景深源配置');
 const target=project.nativeDof;
 if(!target?.source?.bytesBase64){project.nativeDof=clone(donor);return}
 if(target.source.bytesBase64===donor.source.bytesBase64){if(!target.profiles?.some(p=>p.id===d.profileId))throw Error('目标 GPARAM 缺少引用编号');return}
 const base=target.profiles?.[0];if(!base)throw Error('目标 GPARAM 没有可用的景深基础配置');
 const keys=v=>Object.keys(v||{}).sort().join();if(keys(base.values)!==keys(d.values))throw Error('GPARAM 景深字段不兼容，未丢弃来源参数');
 if(target.fields&&donor.fields){const types=new Map(target.fields.map(f=>[f.name,f.type]));for(const f of donor.fields)if(types.get(f.name)!==f.type)throw Error('GPARAM 景深字段类型不兼容：'+f.name)}
 validateNativeDof({mode:'override',profileId:base.id,values:d.values});
 const mapped=value=>{if(keys(base.values)!==keys(value))throw Error('GPARAM 分段景深字段不兼容');validateNativeDof({mode:'override',profileId:base.id,values:value});return clone(value)};
 const segments=d.segments?.map(segment=>({...clone(segment),profileId:base.id,values:mapped(segment.values)}));
 camera.nativeDof={mode:d.mode==='inherit'&&segments?.length?'inherit':'override',profileId:base.id,values:clone(d.values),inheritedProfileId:base.id,inheritedValues:clone(base.values),...(segments?{segments}:{}),transplantedFrom:clone(d.transplantedFrom||{name:donor.source.name,sha256:donor.source.sha256,profileId:d.profileId})};
}
