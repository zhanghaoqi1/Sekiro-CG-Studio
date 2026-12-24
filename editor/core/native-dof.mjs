// GPARAM Lens Simulation keys are kept verbatim to avoid inventing engine units.
export const DOF_FIELDS=[['Enable','启用原生景深','bool'],['UseCameraFocus','使用相机焦点 / 拉焦轨道','bool'],['Lens F','Lens F · 原生光圈参数','float'],['Av (絞り値)','Av · 原生光圈参数','float'],['LinearCoCFactorNear','前景模糊系数（线性模式）','float'],['LinearCoCFactorFar','背景模糊系数（线性模式）','float'],['FocusDist','固定焦距（原生单位）','float'],['NearEnd','近景完全虚化边界（原生单位）','float'],['NearStart','近景开始虚化边界（原生单位）','float'],['FarStart','远景开始虚化边界（原生单位）','float'],['FarEnd','远景完全虚化边界（原生单位）','float'],['FilmSize(mm)','FilmSize(mm) · 原生传感器参数','float']];
const booleans=new Set(['Enable','UseCameraFocus','NearCoCMode Linear','FarCoCMode Linear','HiResolutionBlur','NearFarSeparatedBlur','PreTempAA']);
const integers=new Set(['ApertureShape','CoCBlurCountPreMask','CoCBlurCount(1)','CoCBlurCount(2)','CoCMode']);
export function validateNativeDof(d){if(d?.segments!==undefined){if(!Array.isArray(d.segments))throw Error('原生分段景深无效');let end=-Infinity;for(const segment of d.segments){if(!Number.isFinite(segment.start)||!Number.isFinite(segment.end)||segment.end<segment.start||segment.start<=end)throw Error('原生分段景深时间范围无效');validateNativeDof({...segment,mode:'override',segments:undefined});end=segment.end}}if(!d||d.mode==='inherit')return true;if(d.mode!=='override'||!Number.isInteger(d.profileId)||!d.values)throw Error('原生景深配置无效');const v=d.values;for(const[key]of DOF_FIELDS)if(!(key in v))throw Error('原生景深缺少参数：'+key);for(const[k,x]of Object.entries(v)){if(booleans.has(k)){if(typeof x!=='boolean')throw Error(k+' 必须是开关')}else if(!Number.isFinite(x)||!Number.isFinite(Math.fround(x))||integers.has(k)&&(!Number.isInteger(x)||x< -2147483648||x>2147483647))throw Error(k+' 必须是原生类型可表示的有效数值')}for(const k of ['Lens F','Av (絞り値)','FilmSize(mm)'])if(v[k]<=0||Math.fround(v[k])<=0)throw Error(k+' 必须大于零');for(const k of ['NearEnd','NearStart','FarStart','FarEnd','FocusDist','LinearCoCFactorNear','LinearCoCFactorFar'])if(v[k]<0)throw Error(k+' 不能为负数');if(v.NearEnd>v.NearStart||v.FarStart>v.FarEnd)throw Error('景深边界顺序错误：NearEnd ≤ NearStart，FarStart ≤ FarEnd');return true}
export function setNativeDofValue(d,key,value){if(!d?.values)throw Error('请先读取原生景深参数');const next=structuredClone(d);if(next.mode!=='override')next.inheritedValues=structuredClone(next.values);next.mode='override';next.values[key]=value;validateNativeDof(next);return next}
export function inheritNativeDof(d){const next=structuredClone(d);next.mode='inherit';if(next.inheritedProfileId!==undefined)next.profileId=next.inheritedProfileId;delete next.inheritedProfileId;if(next.inheritedValues)next.values=next.inheritedValues;delete next.inheritedValues;return next}
// Old copy/paste saved the donor's raw MQB references on the overlay,
// even though the editor showed the destination cut's lens settings.
export function followsCutLens(root,overlay){
 const d=overlay?.nativeDof;
 return !!root.nativeDof&&(overlay?.lookPolicy==='destination'||(!d?.transplantedFrom&&Array.isArray(d?.references)));
}
export function applyCutLens(root){
 // Leave key data intact so switching preview modes or undoing is lossless.
 for(const {camera} of root.clips||[]){
  delete camera.nativeDof;
  camera.lookPolicy='destination';
 }
}
export function nativeDofPreview(d){
 if(!d?.values)return null;
 const v=d.values;
 // Approximate the lens response in view-space. Native units stay untouched in the file.
 const aperture=.0016*(8/Math.max(.1,v['Lens F']||8))*(v['Av (絞り値)']||1)*(.019/Math.max(.0001,v['FilmSize(mm)']||.019));
 const enabled=!!v.Enable;
 return {enabled,aperture:enabled?Math.min(.06,aperture):0,maxblur:enabled ? .032:0,
  fixed:v.UseCameraFocus===false?v.FocusDist:null,
  nearLinear:!!v['NearCoCMode Linear'],farLinear:!!v['FarCoCMode Linear'],
  near:[v.NearEnd,v.NearStart,v.LinearCoCFactorNear],far:[v.FarStart,v.FarEnd,v.LinearCoCFactorFar]};
}
export function dofPreviewSettings(camera){
 const strength=Math.max(0,Math.min(100,camera.blur||0));
 if(camera.previewDofMode==='manual')return {aperture:strength/100*.00026,maxblur:.018};
 return nativeDofPreview(camera.nativeDof)||{aperture:.00001+strength/100*.00025,maxblur:.018};
}
