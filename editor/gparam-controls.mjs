const glossary=Object.fromEntries(`
UseNormal|使用法线|考虑表面朝向，影响衣褶和接缝暗部
UseReProj|重用上一帧|降低噪点，快速运动时检查残影
PreventGhost|减少残影|限制旧帧遮蔽残留，配合重投影
EnableUpScale|遮蔽放大|改变遮蔽图的放大处理，检查轮廓漏光
Ver2 Sample Offset|采样偏移|改变周围采样点的间距
Ver2 AO Scale|接触阴影强度|提高会加重接缝暗部，黑衣看不清时先降低
Ver2 AO Offset|遮蔽偏移|调整遮蔽基准，先小幅试调
Ver2 Kernel Scale Base Dist|采样基准距离|控制遮蔽采样范围随距离的变化
Ver2 Kernel Scale Min|采样范围下限|勿超过上限
Ver2 Kernel Scale Max|采样范围上限|控制最宽的采样范围
PrevFrame Strengh|前帧权重|提高可减少噪点，也可能拖影
DepthFadeStart|远距淡化起点|超过该深度开始减弱遮蔽
DepthFadeRange|远距淡化跨度|越大，淡化越缓
PrecisionDepth|深度精度参数|影响深度计算，建议保持源值
PrevFrame Depth Aware|历史深度权重|调整前后帧深度变化的影响
PrevFrame Depth Reject Rate|历史深度剔除率|限制过时的遮蔽信息
Geom Bent Offset|几何弯曲偏移|几何修正项，具体响应待验证
EnableRefLight|引用已有灯光|启用后检查灯光库及灯光编号
HighQualitySkyMask|高质量天空遮罩|改善天空边缘，可能增加开销
SkyMaskMode|天空遮罩模式|算法编号，建议保留源值
MaskDepthThreshold|遮罩深度阈值|影响哪些远景参与光束计算
SkyMaskSizeAngle|天空遮罩张角|弧度，约 1.047 为 60°
SkyMaskCenterPower|遮罩中心指数|控制光束向中心聚集的程度
Sky Multiply Color|天空乘色|按通道缩放天空光色，白色保持原比例
Sky Add Color|天空叠加色|叠加光束颜色，留意高光过曝
SkyColorSaturate|天空饱和度|影响光束颜色的鲜艳程度
SkyColorThreshold|天空颜色阈值|控制参与光束的亮区
ExposureInfluenceRate AddColor|曝光对叠加色的影响|改变光束叠色与曝光的联动
Parallel mode begin ang|平行光起始角|弧度，配合终止角使用
Parallel mode end ang|平行光终止角|弧度，决定角度过渡区间
Fade out begin ang|光束淡出起始角|弧度，约 1.57 为 90°
Fade out end ang|光束淡出终止角|弧度，和起始角的差越大过渡越长
ShaftBlurRange|光束扩散范围|提高让光束扩散更远
ShaftBlurRange for Parallel|平行光扩散范围|平行模式下使用
ShaftBlurFallOff|光束衰减|控制扩散到远端时的亮度下降
ShaftBlurCount|光束模糊次数|次数越多通常越平滑，开销越大
Shadow  Light  Id|投影光源编号|索引而非强度，负值建议保留
Near|投影近界|距离过大可能丢失近处投影
Cascade Dist 0->1|一级阴影分界|近景精度切换距离，三处分界须递增
Cascade Dist 1->2|二级阴影分界|中景切换距离，应位于另外两级之间
Cascade Dist 2->3|三级阴影分界|远景切换距离，应大于二级分界
Far Fade Start|远处阴影淡出起点|超过该距离后逐渐淡出
Far Fade Dist|远处阴影淡出距离|增大后淡出过渡更缓
Cascade Fade Range Scale|阴影层级过渡倍率|调大可缓和层级交界
Shadow Map FilterMode|阴影过滤模式|算法编号，建议沿用源值
Depth Offset|深度偏移|小幅微调，过大会造成阴影脱离物体
Volume Depth|投影体深度|影响投影覆盖，建议保留
Depth Bias|深度偏差|用于减轻自阴影条纹，过大会让阴影悬空
Slope Scaled Depth Bias|斜面偏差倍率|按表面斜率调节深度偏差
Shadow Model Cull Flip|反转投影面剔除|改变投影面的选择，薄布可能漏光
AlignTexel|对齐阴影像素|减轻移动镜头时阴影抖动
DepthRate|深度比率|影响深度计算，建议保留
DepthScale|深度缩放|调整投影深度尺度，建议保留
KernelScale|滤波范围倍率|提高通常会柔化阴影边缘
DepthOffsetScale|深度偏移倍率|放大深度修正，注意物体接地
Blur Count|阴影模糊次数|0 表示不做这一轮模糊
Blur Radius|阴影模糊半径|增大使边缘更柔和，需启用模糊
TempAA Auto Jitter|时域采样抖动|用不同帧的采样偏移平滑边缘
Shadow Map Resolution|阴影分辨率档位|档位编号，请勿填写屏幕像素数
Glow NumLevels|辉光层数|影响大范围扩散与性能
Blur Smoothness|辉光平滑度|调节光晕过渡
Glow Final ColorScale|最终辉光倍率|火光泛白时先降低，再检查曝光
BlurSampleScale|辉光采样间距|增大通常扩大光晕
Blur RgbScale|辉光颜色倍率|控制模糊颜色的亮度
Blur AlphaScale|辉光透明度倍率|控制辉光的混合权重
Enable|启用效果|0 关闭、1 开启。关闭可对比此效果的影响，其他数值保留
Angle|光照方向|两个方向角。面部太黑时先转动一个方向观察亮面位置，角度输入会换算成游戏弧度
DiffColor|漫反射光|主要影响皮肤、布料等大面积亮面。先选光色，再用 W 调强弱
SpecColor|镜面反射光|影响金属和潮湿表面的反光。面具泛白时先减小 W
Sharpness|锐度|调节光照响应的集中程度，不是画面锐化滤镜
SsaoWeight|环境遮蔽权重|越大越强调接触阴影，过大可能压暗衣褶
Hemi Color Up|上半球环境光|模拟从天空方向来的柔光，偏蓝可衬托火场的暖色
Hemi Color Down|下半球环境光|模拟地面反光，轻微提亮下巴与衣物底部
Light1 FollowedCamera|第一灯跟随相机|开启后灯光方向随机位改变，环绕时注意高光漂移
Enable LocalLight1|局部光一|决定是否参与第一组局部光照，依赖场景光源
Enable LocalLight2|局部光二|决定是否参与第二组局部光照，依赖场景光源
LightMask Influence|光照遮罩影响|控制遮罩参与程度，资源没有对应遮罩时可能不明显
Exposure|手动曝光|增大通常让全画面变亮，负值压低火光。建议每次改 0.1
ToneMapMode|色调映射模式|算法编号，非强度。改模式会改变其他对比度参数的效果
FilmicContrast|胶片对比度|影响胶片曲线明暗层次。先小步调整
ReinhardContrast|莱因哈德对比度|对应映射算法的明暗对比，其他模式可能忽略
ReinhardWhiteBalance|莱因哈德白点|对应映射算法的高光白点，影响亮部细节
Enable AutoExposure|自动曝光|0 固定，1 自动适应。切镜时忽明忽暗可设 0
AutoExposure LightAdapt Speed|变亮适应速度|自动测光进入明亮区域后的响应速度
AutoExposure DarkAdapt Speed|变暗适应速度|自动测光进入暗处后的响应速度
AutoExposure Middle Gray|测光中灰|自动曝光的中间亮度参考点
AutoExposure Center Weight|中心测光权重|提高后自动曝光更看重画面中央主体
AutoExposure Adaption Max|曝光适应上限|限制自动调节的最高值，和下限成对设置
AutoExposure Adaption Min|曝光适应下限|限制自动调节的最低值，避免超过上限
FreezeAdaptionFade|淡变时冻结测光|防止黑场令自动曝光补偿过度
Enable Chromatic Aberration|镜头色差|0 关闭，1 开启。画面边缘会出现分色
ToneLateralDispersion[0]|横向色散一|开启色差后影响色彩通道的边缘偏移
ToneLateralDispersion[1]|横向色散二|配合第一组调节色边，过大会影响清晰度
Power|暗角力度|调节边缘压暗程度，具体响应依赖当前着色模式
Range|暗角范围|影响边缘向画面中心的覆盖区域
Shape|暗角形状|影响边缘过渡形状，建议沿用源值
Fov Dependence|视角关联|控制该效果与视野变化的关联，变焦时对照
ColorH|色相|整体偏色，0 为常用基准，微调后检查肤色
ColorS|饱和度|1 为常用基准，降低使颜色更灰，过高容易让火焰过红
ColorV|明度|整体颜色明度倍率，通常从 1 开始
Contrast|全局对比度|1 为常用基准，提高会拉开明暗，留意黑衣细节
GlareNumLevels|泛光层数|控制多尺度模糊层数，常见 6 至 8，层数多可能更耗性能
Glare Luminance|泛光亮度|越高光晕越亮，面具反光刺眼时调低
Glare Threshold|泛光阈值|越低越多区域发光。只有最亮处需要光晕时调高
GlareBloom Alpha|泛光混合量|控制光晕叠入画面的比例，0 为最少，1 为常用值
GlareBloom GaussianRadiusScale|扩散半径|增大会让光晕铺得更开
GlareBloom Saturate Ctrl|泛光色彩控制|影响光晕保留多少原有颜色，建议先调亮度
GlareBloom Smooth|泛光平滑|影响亮区过渡柔和度，过渡生硬时小步试调
GlareBloom FeedbackWeight|泛光历史权重|提高会更多参考前帧，快速运镜时留意拖影
LutSourceId|调色表资源编号|指向游戏调色资源。编号不是浓度，需确保当前地图有对应贴图
Color|雾颜色|远景叠加的基础颜色，W 保留原生第四分量
heightColor|高度雾颜色|随高度变化的雾色，适合调整低处空气感
Dist|雾距离|决定雾随距离变化的区间，按源向量顺序修改
heightDist|高度雾范围|决定高度雾变化区间，和高度偏移一起调整
DistOffset|雾距离偏移|整体平移雾的距离区间
HeightOffset|雾高度偏移|改变高度雾所在高度
heightFogIntensity|高度雾强度|提高通常让低处更朦胧，注意脚下细节
Alpha|雾不透明度|越大遮挡越明显，远处主体不清时减小
VolumeWidth|体积采样宽度|采样网格尺寸，提高可能增加性能开销
VolumeDepth|体积采样深度|深度方向切片数，过低可能产生分层
GameScale|世界比例|距离换算基准，通常保留原值
NearDepth|体积雾近端|体积雾覆盖起点，应小于远端
FarDepth|体积雾远端|覆盖终点。远景需要更大范围，过大可能稀释采样精度
NearOffset|近端偏移|调整靠近镜头的采样起点
DrawTiming|绘制阶段|引擎枚举，不代表浓度，建议保留原值
EnableAnalyticalFog|解析雾|启用额外的解析计算路径，需实机对比
VolumeSliceSampleOffset|切片采样偏移|改变深度切片取样位置，通常不调
CullingBySceneDepth|按场景深度剔除|减少被遮挡区域的计算，注意物体边缘
CancelInScatteringRateFromSSR|反射散射抵消|控制屏幕空间反射中雾散射的抵消程度
FixedDensity|基础雾密度|提高让远处更朦胧，近景发灰先降低。建议每次改 0.001
ScatteringG|散射方向性|接近 0 时散射更均匀，正值更偏向前向散射
LocalLightScale|局部光散射倍率|增大使局部光在雾中更醒目
LocalLightDistScale|局部光距离倍率|调整局部光参与散射的距离范围
HeightFogDistribution|雾高度分布|影响雾密度随高度变化的速度
HeightFogOffset|高度雾偏移|上下移动高度分布
HeightFogReferenceOffset|雾参考高度偏移|平移计算密度的参考位置
HeightFogReferenceModeRate|高度参考混合|影响参考模式的权重，具体响应待验证
HeightFogDensity Scale|高度雾密度倍率|越高越强调近地雾层
AbsorptionScale|吸收系数|按通道控制雾对光的吸收，越高对应颜色衰减越快
SkyColor|天空散射色|改变天空方向的雾光色调
HeightAtten|高度衰减|控制对应散射分量随高度衰减的程度
StartDist|起始距离|对应散射分量开始参与的距离
LightBankId|光源库编号|与光源编号配对，沿用源文件更稳妥
LightId|光源配置编号|引用光照配置，不是强度
DirectColor|正向散射色|迎光方向的雾色
OppositeColor|反向散射色|背光方向的雾色
ShadowSampleCount|雾阴影采样数|增加可减轻粗糙感，也会增加开销
ShadowDither|阴影抖动|用于减轻分层，过强可能出现噪点
AngleClip|角度裁切|控制角度相关剔除，精确阈值含义待验证
EnableReproj|历史重投影|利用历史帧稳定雾效，快速移动时检查残影
JitterXYSize|横纵采样抖动幅度|调高会增大采样位置变化，运动中出现闪烁时先减小
JitterCount|抖动采样数|影响采样分布，建议保留原值
FeedbackWeight|历史帧权重|越高越稳定，也可能增加拖影
SampleCount|采样数量|提高可能减少噪声，同时增加开销
Dither|抖动强度|减轻颜色分层，过高易有颗粒
UseCameraFocus|使用镜头跟焦|开启后跟随焦点轨道或角色骨骼，关闭后使用固定距离
NearEnd|前景完全虚化边界|线性模式下控制近处完全模糊的位置
NearStart|前景虚化起点|线性模式下前景离开清晰区域的位置
FarStart|背景虚化起点|线性模式下从清晰向远处虚化的位置
FarEnd|背景完全虚化边界|线性模式下远景达到最大模糊的位置
FocusDist|固定对焦距离|修改会关闭跟焦；拉焦时使用焦点轨道
SkyMaskRate|天空遮罩权重|影响景深对天空的作用程度
Lens F|光圈参数 F|与 Av 配合调节虚化。此工程弱景深可从 F 32、Av 4 试起
Av (絞り値)|光圈参数 Av|与 F 和传感器参数共同作用，不能直接当作模糊百分比
FilmSize(mm)|传感器尺寸|保留文件原始单位，常见 0.024、0.035，勿直接填 24 或 35
LinearCoCFactorNear|前景线性模糊系数|增大会增强前景模糊，编辑后自动切到前景线性模式
LinearCoCFactorFar|背景线性模糊系数|增大会增强背景模糊，编辑后自动切到背景线性模式
ApertureShape|光圈形状|散景形状枚举，具体编号含义待验证
DiaphragmRotate|光圈旋转|影响散景图案方向
CoCBlurCountPreMask|预遮罩模糊次数|影响虚化边缘的处理，保持整数
CoCBlurCount(1)|第一轮模糊次数|采样次数增加可能更平滑，也更耗性能
CoCBlurCount(2)|第二轮模糊次数|配合第一轮处理散景，使用整数
CoCMode|弥散圆计算模式|算法编号，不等于强度，建议保留原值
NearCoCMode Linear|前景线性模式|开启使用前景线性边界与系数
FarCoCMode Linear|背景线性模式|开启使用远景线性边界与系数
HiResolutionBlur|高分辨率模糊|增加细节，可能增加开销
NearFarSeparatedBlur|前后景分离模糊|分别处理前后景，注意主体轮廓
PreTempAA|前置时域抗锯齿|改变景深与抗锯齿的处理关系
TemporalFeedbackWeight|景深历史权重|提高能减少闪烁，也可能产生残影
`.trim().split('\n').map(line=>{const [name,cn,tip]=line.split('|');return [name,[cn,tip]]}))

export const describe=name=>glossary[name]||[name,'未确认的原生字段，建议保持源值']
const node=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text})
const brief=v=>typeof v==='number'?+v.toFixed(5):typeof v==='boolean'?(v?'开':'关'):Object.values(v).map(brief).join(' / ')
export function renderFields(box,g,d,onChange){
 const profile=g.profiles.find(p=>p.id===d.profileId)
 const search=node('input'),list=node('div')
 search.type='search';search.placeholder='搜索中文名称、用途或英文原名'
 const key='gp-find-'+g.key;search.value=sessionStorage.getItem(key)||''
 search.oninput=()=>{sessionStorage.setItem(key,search.value);for(const e of list.children)e.hidden=!e.dataset.key.includes(search.value.trim().toLowerCase())}
 box.append(search,list)
 for(const f of g.fields){
  const v=d.values[f.key],origin=profile?.values[f.key],row=node('div'),[name,tip]=describe(f.name)
  const same=g.fields.filter(x=>x.name===f.name),num=same.findIndex(x=>x.key===f.key)+1
  const title=node('strong',(same.length>1?'灯 '+num+' · ':'')+name)
  row.className='gp-row';row.dataset.key=[title.textContent,f.name,f.nativeName,tip].join(' ').toLowerCase()
  title.title=f.name+' · '+f.type+' · '+f.key;row.append(title)
  if(origin!==undefined){
   const reset=node('button','↺ 源值 '+brief(origin));reset.title='恢复本字段到所选基础编号的数值';reset.onclick=()=>onChange(f,structuredClone(origin));row.append(reset)
  }
  const cells=node('div');cells.className='gp-cells';row.append(cells)
  const color=/Color/.test(f.name)&&v?.Z!==undefined,angle=f.name==='Angle'
  function add(component,val){
   const input=node('input'),label=node('label')
   input.dataset.gparamField=f.key
   if(component){input.dataset.component=component;label.append(color?({X:'红',Y:'绿',Z:'蓝',W:g.selector==='Light'?'强度 W':'W'})[component]:component)}
   if(typeof val==='boolean'){input.type='checkbox';input.checked=val;label.append(val?'已启用':'已关闭')}
   else{input.type='number';input.step=f.type.startsWith('Int')?'1':'any';input.value=val;input.required=true}
   const apply=n=>onChange(f,component?{...v,[component]:n}:n)
   input.onchange=()=>{if(input.reportValidity())apply(input.type==='checkbox'?input.checked:input.valueAsNumber)}
   label.append(input);cells.append(label)
   if(!component&&f.type.startsWith('Int')&&/^Enable/.test(f.name)&&[0,1].includes(val)){
    const toggle=node('button',val?'已开启 · 点此关闭':'已关闭 · 点此开启');toggle.onclick=()=>apply(1-val);label.append(toggle)
   }
   if(angle){
    const deg=node('input');deg.type='number';deg.step='any';deg.required=true;deg.value=+(val*180/Math.PI).toFixed(3)
    deg.onchange=()=>{if(deg.reportValidity())apply(deg.valueAsNumber*Math.PI/180)}
    label.firstChild.textContent+=' 弧度';label.append('角度 °',deg)
   }
   if(component==='W'&&g.selector==='Light'||!component&&f.type==='Float'&&/^(Exposure|Contrast|FilmicContrast|GlareBloom Alpha|Glare Threshold|ColorS|Alpha|FixedDensity|SsaoWeight)$/.test(f.name)){
    const range=node('input'),span=Math.max(1,Math.abs(val))
    Object.assign(range,{type:'range',min:f.name==='Exposure'?Math.min(-3,val):Math.min(0,val),max:Math.max(f.name==='Exposure'?3:2,span*2),step:'any',value:val,title:'滑动微调，也可直接输入范围外的原生值'})
    range.oninput=()=>input.value=Number(range.value).toFixed(3);range.onchange=()=>apply(+input.value);label.append(range)
   }
  }
  if(v&&typeof v==='object')for(const [k,x] of Object.entries(v))add(k,x);else add(null,v)
  if(color){
   const picker=node('input');picker.type='color';picker.title='修改红、绿、蓝，保留 W。超过 1 的亮色请直接输入数值'
   picker.value='#'+[v.X,v.Y,v.Z].map(n=>Math.round(255*Math.min(1,Math.max(n,0))).toString(16).padStart(2,'0')).join('')
   picker.onchange=()=>{const [X,Y,Z]=picker.value.slice(1).match(/../g).map(x=>parseInt(x,16)/255);onChange(f,{...v,X,Y,Z})};row.append(picker)
  }
  row.append(node('small',tip+(color?'。色块只改 RGB，0 最暗，1 为标准满值':'')+(f.type.startsWith('Int')?'（整数）':'')))
  list.append(row)
 }
 search.oninput()
}
