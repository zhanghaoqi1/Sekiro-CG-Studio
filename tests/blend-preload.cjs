const {contextBridge,ipcRenderer}=require('electron');
const p={schemaVersion:1,id:'workflow-fixture',name:'编辑交互验证',fps:30,cgId:11039999,map:'m11_03',anchor:[0,0,0],assets:{},actors:[],cuts:[{id:'cut-workflow',name:'cut0010',duration:150,actors:{},events:[{id:'sound',kind:'sound',label:'测试声音',start:20,duration:30,owner:null,resourceId:0,soundType:1,dummy:-1,slot:-1}],camera:{position:[0,1.6,-4],rotation:[0,1,0,0],fovH:55,focus:[0,1,0],focusTarget:null,blur:0,keys:{}}}]};
// Extra cue rows exercise scrolling without loading external game assets.
for(let i=0;i<1;i++){const id='actor-'+i;p.assets[id]={id,skeleton:{names:['root'],parents:[-1],referencePose:[[0,0,0,0,0,0,1,1,1,1]]}};p.actors.push({id,assetId:id,label:'角色 '+i,resourceName:'c'+String(i).padStart(4,'0')+'_0000'});p.cuts[0].actors[id]={assetId:id,start:0,end:150,sourceStart:0,speed:1,loop:false,offset:[i,0,0],rotation:[0,0,0,1],visible:true,keys:{}}}
p.cuts[0].camera.clips=[{id:'pasted',start:0,end:150,camera:{...structuredClone(p.cuts[0].camera),lookPolicy:'destination'}}];
p.cuts[0].camera.focusClips=[{start:0,end:150,id:'copied-focus',focus:[1,2,3],blur:0,keys:{focus:[],blur:[]}}];
p.assets['actor-0'].animation={frames:101,fps:30,samples:Array.from({length:101},(_,x)=>[x,0,0,0,0,0,1,1,1,1]).flat()};
p.cuts[0].actors['actor-0'].end=80;
p.cuts.push({...structuredClone(p.cuts[0]),id:'other',name:'cut0090'});
contextBridge.exposeInMainWorld('cg',{example:async()=>p,dirty:async()=>{},save:async p=>ipcRenderer.invoke('workflow:save',p),read:async()=>new Uint8Array(),run:async()=>({}),cancel:async()=>{},pick:async o=>ipcRenderer.invoke('workflow:pick',o)});
