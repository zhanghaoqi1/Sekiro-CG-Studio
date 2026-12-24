const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const byte=v=>Math.round(v*255/100);
export function opacityAt(binding,frame){
 const cfg=binding?.modelOpacity;
 if(cfg){
  const t=clamp((frame-cfg.start)/(cfg.end-cfg.start),0,1);
  return (byte(cfg.from)*(1-t)+byte(cfg.to)*t)/255;
 }
 let value=255;
 for(const [start,len,a,b] of binding?.nativeOpacity||[]){
  if(frame<start)continue;
  value=a+(b-a)*clamp((frame-start)/Math.max(1,len),0,1);
 }
 return value/255;
}
export function applyOpacity(mesh,value){
 const mat=mesh.material;
 mesh.visible=value>0;
 if(mat.opacity===value)return;
 const transparent=value<1;
 if(mat.transparent!==transparent){mat.transparent=transparent;mat.depthWrite=!transparent;mat.needsUpdate=true}
 mat.opacity=value;
}
export function opacityPanel(parent,{getProject,getCut,actorId,edit,status,preview}){
 const c=getCut(),b=c.actors[actorId],actor=getProject().actors.find(a=>a.id===actorId);
 if(!b||!actor?.resourceName?.startsWith('c'))return;
 const box=document.createElement('section');box.id='modelOpacityPanel';
 box.style.cssText='padding:10px 0;border-top:1px solid #354047;display:grid;gap:8px';
 parent.append(box);
 const el=(tag,text='',container=box)=>{const x=document.createElement(tag);x.textContent=text;container.append(x);return x};
 el('strong','模型透明度 · 当前分镜');
 const cfg=b.modelOpacity,mode=el('select');mode.id='actorOpacityMode';
 for(const [v,label] of [['inherit','继承原生设置'],['fixed','固定不透明度'],['fade','按帧渐变']])el('option',label,mode).value=v;
 mode.value=!cfg?'inherit':cfg.mode??(cfg.from===cfg.to?'fixed':'fade');
 const end=Math.max(1,c.duration);
 function save(next){
  edit(p=>{const track=p.cuts.find(x=>x.id===c.id).actors[actorId];if(next)track.modelOpacity={...next,mode:next.mode??(next.from===next.to?'fixed':'fade')};else delete track.modelOpacity});
 }
 const fadeIn={from:0,to:100,start:0,end:Math.min(end,30)};
 const fadeOut={from:100,to:0,start:Math.max(0,end-30),end};
 mode.onchange=()=>save(mode.value==='inherit'?null:mode.value==='fixed'?{from:cfg?.from??100,to:cfg?.from??100,start:0,end}:fadeOut);
 function control(key,label,percent){
  const row=el('div');row.style.cssText='display:flex;align-items:center;gap:6px';
  const title=el('span',label,row);title.style.minWidth='72px';
  const slider=el('input','',row),num=el('input','',row);slider.type='range';num.type='number';
  slider.style.cssText='min-width:0;width:0;flex:1;accent-color:#23cabe';num.style.cssText='width:64px;min-width:0';
  const lo=key==='end'?1:0,hi=percent?100:key==='start'?end-1:end;
  for(const input of [slider,num]){
   input.min=lo;input.max=hi;input.step=1;input.value=clamp(cfg[key],lo,hi);input.setAttribute('aria-label',label+(input===slider?'滑块':'数值'));
   const read=()=>{
    const value=clamp(Math.round(input.valueAsNumber),lo,hi);
    const next={...cfg,[key]:value};
    if(mode.value==='fixed')next.to=next.from;
    if(key==='start')next.end=Math.max(next.end,value+1);
    if(key==='end')next.start=Math.min(next.start,value-1);
    return next;
   };
   input.oninput=()=>{
    if(!Number.isFinite(input.valueAsNumber))return;
    const next=read();(input===slider?num:slider).value=next[key];
    b.modelOpacity=next;try{preview()}finally{b.modelOpacity=cfg}
   };
   input.onchange=()=>{if(!Number.isFinite(input.valueAsNumber)){input.value=cfg[key];preview();return}save(read())};
  }
 }
 if(cfg){
  if(mode.value==='fixed')control('from','不透明度 %',true);
  else{control('start','起始帧');control('end','结束帧');control('from','起始值 %',true);control('to','结束值 %',true)}
 }
 const buttons=el('div');buttons.style.cssText='display:flex;gap:5px;flex-wrap:wrap';
 for(const [label,value] of [['半透明',{from:50,to:50,start:0,end}],['淡入',fadeIn],['淡出',fadeOut],['完全显示',{from:100,to:100,start:0,end}],['恢复继承',null]]){
  const btn=el('button',label,buttons);btn.onclick=()=>save(value)
 }
 const hint=el('div','0% 隐形，100% 不透明。渐变前后保持两端数值，导出写入 MQB。');hint.className='hint';
}
