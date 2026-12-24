const {contextBridge,ipcRenderer}=require('electron');
const camera=()=>({position:[0,1.6,-4],rotation:[0,1,0,0],fovH:55,focus:[0,1,0],blur:30,keys:{}});
const project={schemaVersion:1,id:'gparam-project',name:'原生环境验证',fps:30,cgId:10000030,map:'m10_00',anchor:[0,0,0],assets:{},actors:[],cuts:[0,1].map(i=>({id:'cut'+i,name:'cut00'+(i+1)+'0',duration:150,actors:{},events:[],camera:camera()}))};
const pose=[0,0,0,0,0,0,1,1,1,1];
project.assets.rig={id:'rig',skeleton:{names:['root'],parents:[-1],referencePose:[pose]}};
for(let i=0;i<2;i++){
 const id='owner'+i;project.actors.push({id,assetId:'rig',label:'角色'+i,resourceName:'c100'+i+'_0000'})
 project.cuts[0].actors[id]={assetId:'rig',start:0,end:150,sourceStart:0,speed:1,loop:false,offset:[i,0,0],rotation:[0,0,0,1],visible:true,keys:{}}
}
contextBridge.exposeInMainWorld('cg',{example:async()=>project,dirty:async()=>{},save:p=>ipcRenderer.invoke('native-gparam:save',p),run:q=>ipcRenderer.invoke('native-gparam:run',q),pick:async()=>'/test/s10_00_0030.gparam.dcx',read:async()=>new Uint8Array(),cancel:async()=>{}});
