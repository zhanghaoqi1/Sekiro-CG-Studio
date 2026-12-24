import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import path from 'node:path';import os from 'node:os';import crypto from 'node:crypto';
import {savePortableProject,readProject} from '../desktop/storage.mjs';
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
async function fixture(fn){const r=await fs.mkdtemp(path.join(os.tmpdir(),'cg-source-'));try{await fn(r)}finally{assert.ok(path.resolve(r).startsWith(path.resolve(os.tmpdir())+path.sep));await fs.rm(r,{recursive:true,force:true})}}
test('legacy repeated save uses the matching original copy after game bundle replacement',()=>fixture(async r=>{
 const original=Buffer.from('original binder'),source=path.join(r,'game.dcx'),file=path.join(r,'edit.scgproj');await fs.writeFile(source,original);
 const p={schemaVersion:1,assets:{},actors:[],cuts:[],native:{source,sourceHash:hash(original)}};await savePortableProject(p,file);p.projectFile=file;
 for(let i=0;i<3;i++){await fs.writeFile(source,'exported game '+i);await savePortableProject(p,file);const reloaded=await readProject(file);assert.deepEqual(await fs.readFile(reloaded.native.source),original);assert.equal(reloaded.native.sourceHash,hash(original))}
 assert.equal(p.native.source,source,'saving never modifies the live project or source');
}));
test('read recovers an old bad path from exact asset hash without changing scene edits',()=>fixture(async r=>{
 const data=Buffer.from('original'),h=hash(data),dir=path.join(r,'edit.assets');await fs.mkdir(dir);await fs.writeFile(path.join(dir,h+'.dcx'),data);await fs.writeFile(path.join(r,'game.dcx'),'changed');
 const file=path.join(r,'edit.scgproj'),p={assets:{},actors:[],cuts:[{camera:{keys:{focus:[{frame:12,value:[1,2,3]}]}}}],native:{source:'game.dcx',sourceHash:h}};await fs.writeFile(file,JSON.stringify(p));const loaded=await readProject(file);
 assert.deepEqual(await fs.readFile(loaded.native.source),data);assert.deepEqual(loaded.cuts,p.cuts);
}));
test('unrecoverable save fails before replacing the project and never blesses a changed hash',()=>fixture(async r=>{
 const file=path.join(r,'edit.scgproj'),source=path.join(r,'game.dcx');await fs.writeFile(file,'keep existing project');await fs.writeFile(source,'changed');
 const p={assets:{},native:{source,sourceHash:'0'.repeat(64)}};await assert.rejects(savePortableProject(p,file),/修改|缺失/);assert.equal(await fs.readFile(file,'utf8'),'keep existing project');assert.equal(p.native.sourceHash,'0'.repeat(64));
}));
