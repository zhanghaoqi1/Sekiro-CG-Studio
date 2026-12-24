import {createCameraPath,movePathControl,insertPathPoint,removePathPoint,pathControlPosition,pathLength,setPathPointMode} from './core/camera-path.mjs';
import {bakeCameraPath} from './core/camera-path-edit.mjs';
import {evaluateCamera,interpolateKeys,setKey,clamp} from './core/evaluate.mjs';

// Modeless controls: viewport drags and each numeric operation commit once.
export class CameraPathEditor {
 constructor(ctx){this.ctx=ctx;this.selection=null;this.cutId=null;this.panel=document.createElement('section');this.panel.id='cameraPathPanel';this.panel.hidden=true;this.panel.innerHTML=`<header><strong>三维路径运镜</strong><button id="closePath">×</button></header>
 <p>① 调路线　② 调进度　③ 编辑朝向 / 焦点。角色和骨骼保持原样。</p>
 <div class="pathActions"><button id="createPath">从当前运镜创建路线</button><button id="pathEnabled">启用路径</button></div>
 <div class="pathRow"><label>开始帧 <input id="pathStart" type="number" min="0" step="1"></label><label>结束帧 <input id="pathEnd" type="number" min="1" step="1"></label><button id="applyPathRange">应用区间</button></div>
 <div class="pathRow"><select id="pathPoint" aria-label="路线控制点"></select><select id="pathHandle" aria-label="路线手柄"><option value="position">控制点</option><option value="in">入手柄</option><option value="out">出手柄</option></select><select id="pathMode" aria-label="空间切线"><option value="auto">自动平滑</option><option value="free">自由</option><option value="aligned">对齐</option><option value="linear">直线</option></select></div>
 <div class="pathRow">${['X','Y','Z'].map(a=>`<label>${a} <input id="path${a}" type="number" step=".05"></label>`).join('')}<button id="applyPathPosition">应用坐标</button></div>
 <div class="pathActions"><button id="insertPathMid">插入中间点</button><button id="insertPathView">在自由机位插入点</button><button id="removePathPoint">删除点</button></div>
 <div class="pathActions"><button id="pathPerspective">观察路线</button><button id="pathTop">俯视</button><button id="pathSide">侧视</button></div>
 <div class="pathRow"><label>当前帧进度 % <input id="pathProgressValue" type="number" min="0" max="100" step="1"></label><button id="recordPathProgress">记录进度</button><button id="editPathProgress">编辑进度曲线</button></div>
 <div class="pathActions"><button id="resetPathProgress">重置进度 0→100%</button><button id="bakePath">烘焙整镜头位置关键帧</button></div><p id="pathSummary"></p><p>双击空间点或手柄后拖动坐标轴。进度 0–1 表示路线起终点，可设停顿、倒退和贝塞尔缓动。停用路径可恢复原位置曲线。</p>`;
 document.getElementById('viewport').append(this.panel);this.$=id=>this.panel.querySelector('#'+id);
 const action=(id,fn)=>this.$(id).onclick=()=>{try{fn()}catch(e){ctx.status(e.message)}};
 action('closePath',()=>this.close());
 action('createPath',()=>{const c=ctx.cut();if(c.camera.previewUnavailable)throw Error('当前镜头未解码，无法创建路径');if(c.camera.path)throw Error('本镜头已有路线，请调整现有路线，避免覆盖');const range=ctx.range()||{start:0,end:c.duration};if(range.end<=range.start)throw Error('请选择至少两帧');const original={...c,camera:{...c.camera,path:undefined}};this.mutate(cam=>cam.path=createCameraPath([range.start,(range.start+range.end)/2,range.end].map(f=>evaluateCamera(original,f).position),range));this.select({pointId:ctx.cut().camera.path.points[0].id,handle:'position'});ctx.view.framePath();ctx.progress();});
 action('pathEnabled',()=>this.mutate(cam=>{if(!cam.path)throw Error('请先创建路线');cam.path.enabled=!cam.path.enabled}));
 action('applyPathRange',()=>this.mutate(cam=>{const start=Number(this.$('pathStart').value),end=Number(this.$('pathEnd').value);if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end>ctx.cut().duration)throw Error('帧区间必须在分镜内且结束帧大于开始帧');cam.path.start=start;cam.path.end=end}));
 this.$('pathPoint').onchange=()=>this.select({pointId:this.$('pathPoint').value,handle:'position'});
 this.$('pathHandle').onchange=()=>this.select({...this.selection,handle:this.$('pathHandle').value});
 this.$('pathMode').onchange=()=>{try{this.mutate(cam=>cam.path=setPathPointMode(cam.path,this.selection.pointId,this.$('pathMode').value))}catch(e){ctx.status(e.message)}};
 action('applyPathPosition',()=>this.move(this.selection,['X','Y','Z'].map(a=>Number(this.$('path'+a).value))));
 action('insertPathMid',()=>{const path=ctx.cut().camera.path,i=path.points.findIndex(p=>p.id===this.selection?.pointId),a=path.points[i],b=path.points[Math.min(i+1,path.points.length-1)];if(!a)throw Error('请选择控制点');this.insert(a.position.map((v,j)=>(v+b.position[j])/2))});
 action('insertPathView',()=>this.insert(ctx.view.record().position));
 action('removePathPoint',()=>this.mutate(cam=>cam.path=removePathPoint(cam.path,this.selection.pointId)));
 for(const [id,kind]of [['pathPerspective','perspective'],['pathTop','top'],['pathSide','side']])action(id,()=>ctx.view.framePath(kind));
 action('editPathProgress',()=>ctx.progress());
 action('recordPathProgress',()=>{const v=Number(this.$('pathProgressValue').value);if(!Number.isFinite(v)||v<0||v>100)throw Error('进度必须在 0–100%');this.mutate(cam=>cam.path.progress=setKey(cam.path.progress,Math.round(ctx.frame()),v/100,'smooth'))});
 action('resetPathProgress',()=>this.mutate(cam=>cam.path.progress=[{frame:cam.path.start,value:0,mode:'smooth'},{frame:cam.path.end,value:1,mode:'smooth'}]));
 action('bakePath',()=>{let n;ctx.edit(p=>n=bakeCameraPath(p.cuts.find(c=>c.id===ctx.cut().id)));ctx.status(`已烘焙整镜头 ${n} 帧，保持区间外机位；路径定义保留，可撤销。`)});
 document.getElementById('cameraPath').onclick=()=>this.open();
 }
 mutate(fn){const id=this.ctx.cut().id;this.ctx.edit(p=>fn(p.cuts.find(c=>c.id===id).camera));this.ctx.view.update(this.ctx.project(),this.ctx.cut(),this.ctx.frame());this.syncContext()}
 move(selection,position){this.mutate(cam=>cam.path=movePathControl(cam.path,selection,position));this.select(selection)}
 insert(position){let id;this.mutate(cam=>{const prev=new Set(cam.path.points.map(p=>p.id));cam.path=insertPathPoint(cam.path,this.selection?.pointId||cam.path.points.at(-1).id,position);id=cam.path.points.find(p=>!prev.has(p.id)).id});this.select({pointId:id,handle:'position'})}
 select(selection){this.selection=selection;this.ctx.view.selectPathControl(selection);this.syncContext()}
 open(){this.ctx.free();this.panel.hidden=false;this.ctx.view.setPathEditing(true);this.syncContext();if(this.ctx.cut().camera.path)this.ctx.view.framePath();this.ctx.status('路径编辑：双击空间点或手柄，再拖动坐标轴；右下角同步显示镜头构图。')}
 close(){this.panel.hidden=true;this.ctx.view.setPathEditing(false);this.ctx.restoreSelection?.()}
 reset(){this.panel.hidden=true;this.selection=null;this.cutId=null;this.ctx.view.setPathEditing(false)}
 syncContext(){const c=this.ctx.cut(),path=c.camera.path;if(this.cutId!==c.id){this.cutId=c.id;this.selection=null}if(this.panel.hidden)return;
 const available=!!path;for(const e of this.panel.querySelectorAll('input,select,button'))if(!['closePath','createPath'].includes(e.id))e.disabled=!available;this.$('createPath').disabled=available;
 if(!path){this.$('pathSummary').textContent='尚未创建路线。创建后保留原来的位置关键帧。';return}
 if(!path.points.some(p=>p.id===this.selection?.pointId))this.selection={pointId:path.points[0].id,handle:'position'};
 const point=path.points.find(p=>p.id===this.selection.pointId),pos=pathControlPosition(path,this.selection),options=path.points.map((p,i)=>`<option value="${p.id}">路线点 ${i+1}</option>`).join('');if(this.$('pathPoint').innerHTML!==options)this.$('pathPoint').innerHTML=options;this.$('pathPoint').value=point.id;this.$('pathHandle').value=this.selection.handle;this.$('pathMode').value=point.mode;
 const assign=(id,v)=>{if(document.activeElement!==this.$(id))this.$(id).value=v};for(let i=0;i<3;i++)assign('path'+['X','Y','Z'][i],Number(pos[i].toFixed(5)));assign('pathStart',path.start);assign('pathEnd',path.end);assign('pathProgressValue',Number((clamp(interpolateKeys(path.progress,this.ctx.frame(),0),0,1)*100).toFixed(2)));
 this.$('pathEnabled').textContent=path.enabled?'停用路径（恢复原曲线）':'启用路径';this.$('pathSummary').textContent=`${path.enabled?'路径驱动机位':'使用原位置曲线'} · ${path.points.length} 点 · ${pathLength(path).toFixed(2)} 米 · ${path.start}–${path.end} 帧。朝向、视角和焦点继续使用原通道。`;if(!this.ctx.view.dragging)this.ctx.view.selectPathControl(this.selection);
 }
}
