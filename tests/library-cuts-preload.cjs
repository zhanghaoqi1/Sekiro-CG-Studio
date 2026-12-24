const {contextBridge,ipcRenderer}=require('electron');
const pose=[0,0,0,0,0,0,1,1,1,1],bank='D:/Game/chr/c1234.anibnd.dcx';
const binding={assetId:'rig',start:0,end:150,sourceStart:0,speed:1,loop:false,offset:[0,0,0],rotation:[0,0,0,1],visible:true,keys:{}};
const camera={position:[0,1.6,-4],rotation:[0,1,0,0],fovH:55,focus:[0,1,0],keys:{}};
const p={schemaVersion:1,id:'library-cuts',name:'动画库复用与删除验证',fps:30,cgId:11039999,map:'m11_03',anchor:[0,0,0],assets:{rig:{id:'rig',source:bank,member:'old.hkx',character:'c1234',skeleton:{names:['root'],parents:[-1],referencePose:[pose]},meshes:[]}},actors:[{id:'actor',assetId:'rig',label:'角色',resourceName:'c1234_0000',modelMasks:[1]}],cuts:[{id:'first',name:'cut0010',duration:150,actors:{actor:binding},events:[],camera},{id:'second',name:'cut0020',duration:40,actors:{actor:{...binding,end:40}},events:[],camera:structuredClone(camera)}]};
contextBridge.exposeInMainWorld('cg',{example:async()=>p,dirty:async()=>{},save:p=>ipcRenderer.invoke('lc:save',p),run:q=>ipcRenderer.invoke('lc:run',q),pick:o=>ipcRenderer.invoke('lc:pick',o),read:async()=>new Uint8Array(),cancel:async()=>{}});
