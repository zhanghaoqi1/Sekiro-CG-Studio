import {applyTwoPointCamera} from './core/camera-motions.mjs';

const node=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e};
const easing=[['smooth','平稳起步与停下'],['linear','匀速'],['easeIn','逐渐加速'],['easeOut','逐渐减速']];
export class CameraAssistants{
 constructor(ctx){
  this.ctx=ctx;this.panel=null;this.captures={};this.context=null;
  for(const [id,method]of [['twoPoint','movePanel']])document.getElementById(id).onclick=()=>{try{this.ctx.setFrame(Math.round(this.ctx.frame()));if(this.ctx.cut().camera.previewUnavailable){const body=this.ctx.modal('镜头助手暂不可用');body.append(node('div','error','当前分镜的原生相机数据未解码，不能用镜头助手直接重建。请先选择相机可正常预览的分镜。'));return}this[method]()}catch(e){this.ctx.status(e.message)}};
  this.notice=node('div','assistantNotice');this.notice.id='cameraAssistantNotice';this.notice.hidden=true;document.getElementById('viewport').append(this.notice);
 }
 identity(){return this.ctx.project().id+':'+this.ctx.cut().id}
 field(body,label,id,value,{options,min,max,step=1,onchange}={}){
  const l=node('label','assistantField',label),e=node(options?'select':'input');e.id=id;
  if(options)for(const [value,text]of options){const o=node('option','',text);o.value=value;e.append(o)}else{e.type='number';e.step=step;if(min!==undefined)e.min=min;if(max!==undefined)e.max=max}
  e.value=value??'';if(onchange)e.onchange=onchange;l.append(e);body.append(l);return e;
 }
 check(body,label,id,checked){const l=node('label','assistantCheck'),e=node('input');e.type='checkbox';e.id=id;e.checked=checked;l.append(e,document.createTextNode(label));body.append(l);return e}
 button(body,label,id,fn){const b=node('button','',label);b.id=id;b.type='button';b.onclick=()=>{try{fn()}catch(e){this.fail(body,e.message)}};body.append(b);return b}
 fail(body,text){let e=body.querySelector('.assistantError');if(!e){e=node('div','assistantError error');e.setAttribute('role','alert');body.append(e)}e.textContent=text;this.ctx.status(text)}
 complete(message,warnings=[]){
  this.ctx.cameraView();this.ctx.status(message);this.notice.replaceChildren(node('strong','',message));
  if(warnings.length)this.notice.append(node('div','',warnings.join('\n')));
  const close=node('button','','×');close.title='关闭提示';close.onclick=()=>this.notice.hidden=true;this.notice.append(close);this.notice.hidden=false;
 }
 range(){const r=this.ctx.range(),c=this.ctx.cut(),start=r?.start??Math.round(this.ctx.frame());return {start,end:r?.end??Math.min(c.duration,start+this.ctx.project().fps*2)}}
 movePanel(){
  if(this.panel&&!this.panel.hidden){this.panel.hidden=true;return}
  if(this.context!==this.identity()){this.captures={};this.context=this.identity()}
  if(!this.panel){this.panel=node('div','twoPointPanel');this.panel.id='twoPointPanel';document.getElementById('viewport').append(this.panel)}
  this.panel.replaceChildren();this.panel.hidden=false;this.ctx.freeView();const panel=this.panel;
  const heading=node('div','assistantPanelHeading');heading.append(node('strong','','两点运镜'));const close=node('button','','×');close.title='收起（保留已记录位置）';close.onclick=()=>panel.hidden=true;heading.append(close);panel.append(heading,node('div','hint','这个面板不挡住自由观察。先摆好观察视角，再记录起点和终点。'));
  const fromInfo=node('div','assistantSummary'),toInfo=node('div','assistantSummary');
  this.button(panel,'① 记录当前视角为起点','captureMoveStart',()=>{this.captures.from=structuredClone(this.ctx.readView());refresh()});panel.append(fromInfo);
  this.button(panel,'② 记录当前视角为终点','captureMoveEnd',()=>{this.captures.to=structuredClone(this.ctx.readView());refresh()});panel.append(toInfo);
  const r=this.range(),start=this.field(panel,'开始帧','moveStart',r.start,{min:0,max:this.ctx.cut().duration}),end=this.field(panel,'结束帧','moveEnd',r.end,{min:0,max:this.ctx.cut().duration}),ease=this.field(panel,'运镜节奏','moveEasing','smooth',{options:easing});
  const summary=node('div','hint');panel.append(summary,node('div','hint','会替换区间内相机的位置、旋转、焦点、视野角与预览强度关键帧。角色动作不变，支持一次撤销。'));
  const text=shot=>shot?`位置 ${shot.position.map(v=>v.toFixed(2)).join(', ')}\n视野角 ${shot.fovH.toFixed(1)}° · 预览强度 ${shot.blur.toFixed(0)}\n焦点 ${shot.focus.map(v=>v.toFixed(2)).join(', ')}\n旋转 ${shot.rotation.map(v=>v.toFixed(3)).join(', ')}`:'尚未记录';
  const refresh=()=>{fromInfo.textContent=text(this.captures.from);toInfo.textContent=text(this.captures.to);summary.textContent=`约 ${Math.max(0,Number(end.value)-Number(start.value))/this.ctx.project().fps} 秒（${this.ctx.project().fps} 帧 / 秒）`};start.oninput=end.oninput=refresh;refresh();
  this.button(panel,'③ 生成两点运镜','generateMove',()=>{if(this.context!==this.identity())throw Error('分镜已切换，请重新记录起点和终点');if(!this.captures.from||!this.captures.to)throw Error('请先记录起点和终点');let result;const s=Number(start.value);this.ctx.edit(p=>{result=applyTwoPointCamera(p.cuts.find(c=>c.id===this.ctx.cut().id),{start:s,end:Number(end.value),from:this.captures.from,to:this.captures.to,easing:ease.value})});panel.hidden=true;this.ctx.setFrame(s);this.complete(`已生成 ${result.count} 帧两点运镜，可播放查看。`,result.warnings)});
 }
 reset(){this.captures={};this.context=null;if(this.panel)this.panel.hidden=true;this.notice.hidden=true}
 syncContext(){if(this.context&&this.context!==this.identity())this.reset()}
}
