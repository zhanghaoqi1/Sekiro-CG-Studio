// Run: node_modules/.bin/electron tests/detailed-properties-ui.cjs
// Hidden standalone fixture: no app state, game files, or OS clipboard access.
const {app,BrowserWindow}=require('electron');
const path=require('node:path');
app.whenReady().then(async()=>{
 const win=new BrowserWindow({show:false,width:1000,height:900,webPreferences:{contextIsolation:true,nodeIntegration:false}});
 try{
  await win.loadFile(path.join(__dirname,'fixtures','detailed-properties.html'));
  const deadline=Date.now()+12000;let result;
  while(Date.now()<deadline){result=await win.webContents.executeJavaScript('window.fixtureResult');if(result)break;await new Promise(resolve=>setTimeout(resolve,50))}
  if(!result)throw Error('Detailed properties UI fixture timed out');
  process.stdout.write(JSON.stringify(result,null,2)+'\n');app.exit(result.ok?0:1);
 }catch(error){process.stderr.write(String(error.stack||error)+'\n');app.exit(1)}
});
