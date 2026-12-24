import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import path from 'node:path';import os from 'node:os';
import {savePortableProject,readProject} from '../desktop/storage.mjs';
import {ProjectClipboard} from '../desktop/project-clipboard.mjs';
test('sound event files travel through clipboard and moved portable projects',async t=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'cg-audio-portable-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));
 const fev=path.join(root,'source.fev'),fsb=path.join(root,'source.fsb');await fs.writeFile(fev,'event bytes');await fs.writeFile(fsb,'encoded wave bytes');
 const dependency={version:1,event:'p110100104',fev:{dataPath:fev,dataHash:'abc'},banks:[{name:'m11',dataPath:fsb,dataHash:'def'}]};
 let text='';const transport=new ProjectClipboard({root,clipboard:{readText:()=>text,writeText:v=>{text=v}}});
 const clip=await transport.write({version:1,kind:'sound',fps:60,assets:{},actors:[],data:{event:{kind:'sound',resourceId:110100104,audioDependency:dependency}}},p=>p);
 await fs.unlink(fev);await fs.unlink(fsb);const read=await transport.read(()=>{});
 assert.equal(await fs.readFile(read.data.event.audioDependency.banks[0].dataPath,'utf8'),'encoded wave bytes');
 const project={schemaVersion:1,assets:{},actors:[],cuts:[{events:[clip.data.event]}],native:null};const file=path.join(root,'saved','test.scgproj');await savePortableProject(project,file);
 const stored=JSON.parse(await fs.readFile(file,'utf8'));assert.equal(path.isAbsolute(stored.cuts[0].events[0].audioDependency.fev.dataPath),false);
 const moved=path.join(root,'moved');await fs.cp(path.dirname(file),moved,{recursive:true});await fs.rm(path.join(root,'work'),{recursive:true,force:true});const loaded=await readProject(path.join(moved,'test.scgproj'));
 assert.equal(await fs.readFile(loaded.cuts[0].events[0].audioDependency.fev.dataPath,'utf8'),'event bytes');
 assert.equal(await fs.readFile(loaded.cuts[0].events[0].audioDependency.banks[0].dataPath,'utf8'),'encoded wave bytes');
});
