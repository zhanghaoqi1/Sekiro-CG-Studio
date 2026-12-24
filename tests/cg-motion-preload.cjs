const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('cg',{
 example:()=>ipcRenderer.invoke('motion:example'),dirty:async()=>{},
 save:p=>ipcRenderer.invoke('motion:save',p),load:()=>ipcRenderer.invoke('motion:load'),
 pick:o=>ipcRenderer.invoke('motion:pick',o),read:p=>ipcRenderer.invoke('motion:read',p),
 run:q=>ipcRenderer.invoke('motion:run',q),cancel:async()=>{}
});
