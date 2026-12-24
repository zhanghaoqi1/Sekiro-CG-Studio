import {test} from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs/promises';import path from 'node:path';import Module,{createRequire} from 'node:module';

// Native dialogs require user interaction; substitute that boundary only. Run
// the production IPC handlers and real on-disk preference storage unchanged.
async function session(userData){
 const file=path.resolve(process.env.CG_TEST_MAIN||'desktop/main.cjs'),handlers=new Map(),seen=[];let next={canceled:true,filePaths:[]};
 const electron={app:{getPath:()=>userData,whenReady:()=>new Promise(()=>{}),on:()=>{}},BrowserWindow:class{},ipcMain:{handle:(name,fn)=>handlers.set(name,fn)},dialog:{showOpenDialog:async(_win,options)=>{seen.push(options);return next}}};
 const module=new Module(file),require=createRequire(file);module.filename=file;module.paths=Module._nodeModulePaths(path.dirname(file));module.require=name=>name==='electron'?electron:require(name);module._compile(await fs.readFile(file,'utf8'),file);
 return {seen,run:q=>handlers.get('cg:run')(null,q),choose:async(purpose,result)=>{next=result||{canceled:true,filePaths:[]};return handlers.get('cg:pick')(null,{purpose,filters:[{name:'test',extensions:['dcx']}]})}};
}
test('real picker IPC keeps per-entry defaults across restarts and ignores cancel',async()=>{
 const root=path.resolve('work/dialog-ipc-'+crypto.randomUUID()),cg=path.join(root,'CG'),actors=path.join(root,'角色');await fs.mkdir(cg,{recursive:true});await fs.mkdir(actors,{recursive:true});
 const a=await session(root);await a.choose('importCG',{canceled:false,filePaths:[path.join(cg,'cut.dcx')]});await a.choose('addActor',{canceled:false,filePaths:[path.join(actors,'c9904.dcx')]});
 const b=await session(root);await b.choose('importCG');assert.equal(b.seen.at(-1).defaultPath,cg);await b.choose('addActor');assert.equal(b.seen.at(-1).defaultPath,actors);
 const c=await session(root);await c.choose('importCG');assert.equal(c.seen.at(-1).defaultPath,cg,'cancel must not replace the prior selection');
});

test('production IPC admits native transition reading and returns real worker frames',async()=>{const root=path.resolve('work/transition-ipc-'+crypto.randomUUID());await fs.mkdir(root,{recursive:true});const file=path.join(root,'mqb.json');await fs.writeFile(file,JSON.stringify({Resources:[{Unk48:15}],Cuts:[{Timelines:[{Dispositions:[{ResourceIndex:0,StartFrame:0,Duration:30,CustomData:[{Name:'fadeCol',Value:0}]}]}]}]}));const s=await session(root),rows=await s.run({command:'loadNativeTransitions',project:{native:{metadata:{mqb:file}},cuts:[{nativeCutIndex:0}]}});assert.equal(rows[0].native[0].duration,30);assert.equal(rows[0].native[0].kind,'in')});
