const {contextBridge,ipcRenderer}=require('electron');
const keys=[0,30,60,90,120].map((frame,i)=>({frame,value:[i%2?10:0,1.6,-4],mode:'linear'}));
const project={schemaVersion:1,id:'timeline-key-project',name:'时间轴关键帧验证',fps:30,cgId:11039999,map:'m11_03',anchor:[0,0,0],assets:{},actors:[],cuts:[{id:'timeline-key-cut',name:'cut0010',duration:150,actors:{},events:[],camera:{position:[0,1.6,-4],rotation:[0,1,0,0],fovH:55,focus:[0,1,0],blur:0,keys:{position:keys,focus:structuredClone(keys)}}}]};
contextBridge.exposeInMainWorld('cg',{example:async()=>project,dirty:async()=>{},save:async p=>ipcRenderer.invoke('timeline-key-test:save',p),read:async()=>new Uint8Array(),run:async()=>({}),cancel:async()=>{}});
