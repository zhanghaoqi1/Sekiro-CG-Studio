import {actorMasks,setActorMask,restoreActorMasks} from './core/model-masks.mjs';
export function renderModelMasksPanel(parent,{getProject,getCut,actorId,edit,status}){
 const p=getProject(),c=getCut(),a=p.actors.find(a=>a.id===actorId);if(!a||!c.actors[actorId])return;const box=document.createElement('details');box.id='modelMasksPanel';const title=document.createElement('summary');title.textContent='角色 Mask 显示 · 当前分镜';box.append(title);parent.append(box);const values=actorMasks(p,c,a),grid=document.createElement('div');grid.style.cssText='display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px';
 for(let i=0;i<32;i++){const l=document.createElement('label');const input=document.createElement('input');input.type='checkbox';input.checked=values[i];input.dataset.maskIndex=String(i);input.onchange=()=>edit(p=>setActorMask(p,c.id,actorId,i,input.checked));l.append(input,document.createTextNode(' Mask '+i));grid.append(l)}box.append(grid);
 const button=(name,fn)=>{const b=document.createElement('button');b.textContent=name;b.onclick=fn;box.append(b)};
 button('全部显示',()=>edit(p=>p.cuts.find(x=>x.id===c.id).actors[actorId].modelMasks=Array(32).fill(true)));
 button('全部隐藏',()=>edit(p=>p.cuts.find(x=>x.id===c.id).actors[actorId].modelMasks=Array(32).fill(false)));
 button('恢复原生设置',()=>edit(p=>restoreActorMasks(p,c.id,actorId)));
 button('同步到整部 CG',()=>{edit(p=>{for(const cut of p.cuts)if(cut.actors[actorId])cut.actors[actorId].modelMasks=actorMasks(p,c,a)});status('已同步该角色在所有分镜中的 Mask 设置')});
 const hint=document.createElement('div');hint.className='hint';hint.textContent='勾选为显示。作用于本分镜整段，并写入 MQB 的 dispMask0–31；预览按模型材质中的 Mask 分组过滤，未加载模型时仍可编辑。';box.append(hint);
}
