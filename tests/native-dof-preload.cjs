const {contextBridge,ipcRenderer}=require('electron');
const camera=()=>({position:[0,1.6,-4],rotation:[0,1,0,0],fovH:55,focus:[0,1,0],blur:30,keys:{}});
const project={schemaVersion:1,id:'dof-project',name:'原生景深验证',fps:30,cgId:10000030,map:'m10_00',anchor:[0,0,0],assets:{},actors:[],cuts:[0,1].map(i=>({id:'cut'+i,name:'cut00'+(i+1)+'0',duration:150,actors:{},events:[],camera:camera()}))};
contextBridge.exposeInMainWorld('cg',{example:async()=>project,dirty:async()=>{},save:async p=>ipcRenderer.invoke('native-dof:save',p),run:q=>ipcRenderer.invoke('native-dof:run',q),pick:async()=>'/test/s10_00_0000.gparam.dcx',read:async()=>new Uint8Array(),cancel:async()=>{}});
