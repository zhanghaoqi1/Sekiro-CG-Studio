// Native names and field-index keys come from the actual GPARAM source, including duplicate labels.
export function validateGparamValue(type,v){
 if(/^Bool[AB]$/.test(type)){if(typeof v!=='boolean')throw Error('GPARAM 开关类型无效');return true}
 if(/^Float[234]$/.test(type)){const keys='XYZW'.slice(0,Number(type.at(-1))).split('');if(!v||typeof v!=='object'||Object.keys(v).sort().join()!==[...keys].sort().join())throw Error('GPARAM 向量无效');for(const k of keys)validateGparamValue('Float',v[k]);return true}
 if(type==='Float'){if(typeof v!=='number'||!Number.isFinite(v)||!Number.isFinite(Math.fround(v)))throw Error('GPARAM Float32 无效');return true}
 if(/^Int[AB]$/.test(type)){if(!Number.isInteger(v)||v< -2147483648||v>2147483647)throw Error('GPARAM Int32 无效');return true}
 throw Error('不支持 GPARAM 类型 '+type)
}
export function validateNativeGparam(config,data){for(const [key,d]of Object.entries(config?.groups||{})){if(d.mode==='inherit')continue;const g=data?.groups?.find(x=>x.key===key);if(!g||d.mode!=='override'||!g.profiles.some(p=>p.id===d.profileId))throw Error('请读取匹配的 GPARAM 源配置');if(Object.keys(d.values||{}).sort().join()!==g.fields.map(f=>f.key).sort().join())throw Error('GPARAM 字段缺失或未知');for(const f of g.fields)validateGparamValue(f.type,d.values[f.key])}return true}
export function setNativeGparamValue(config,data,groupKey,fieldKey,value){const result=structuredClone(config),d=result.groups[groupKey],g=data.groups.find(x=>x.key===groupKey),f=g?.fields.find(x=>x.key===fieldKey);if(!f||!d)throw Error('未知原生 GPARAM 字段');validateGparamValue(f.type,value);d.inheritedValues??=structuredClone(d.values);d.inheritedProfileId??=d.profileId;d.mode='override';d.values[fieldKey]=value;validateNativeGparam(result,data);return result}
export function inheritNativeGparamGroup(config,key){const result=structuredClone(config),d=result.groups[key];if(!d)return result;d.mode='inherit';if(d.inheritedValues)d.values=d.inheritedValues;if(d.inheritedProfileId!==undefined)d.profileId=d.inheritedProfileId;delete d.inheritedValues;delete d.inheritedProfileId;return result}
