import {test} from 'node:test';import assert from 'node:assert/strict';
import fs from 'node:fs/promises';import path from 'node:path';
import * as memory from '../desktop/dialog-memory.mjs';
const ROOT=path.resolve('work/dialog-memory-tests');
test('CG and actor dialogs remember different directories across restarts',async()=>{
 assert.equal(typeof memory.DialogMemory,'function');
 const dir=path.join(ROOT,crypto.randomUUID()),file=path.join(dir,'preferences.json'),cg=path.join(dir,'CG'),actor=path.join(dir,'角色');
 await fs.mkdir(cg,{recursive:true});await fs.mkdir(actor,{recursive:true});
 const first=await new memory.DialogMemory(file).load();await first.remember('importCG',path.join(cg,'a.dcx'));await first.remember('addActor',path.join(actor,'c9904.dcx'));
 const next=await new memory.DialogMemory(file).load();assert.equal(await next.directory('importCG'),cg);assert.equal(await next.directory('addActor'),actor);assert.equal(await next.directory('importModel'),undefined);
});
test('corrupt preferences and removed folders do not prevent opening a dialog',async()=>{
 assert.equal(typeof memory.DialogMemory,'function');
 const dir=path.join(ROOT,crypto.randomUUID()),file=path.join(dir,'preferences.json');await fs.mkdir(dir,{recursive:true});await fs.writeFile(file,'{broken');
 const saved=await new memory.DialogMemory(file).load();assert.equal(await saved.directory('importCG'),undefined);
 await saved.remember('importCG',path.join(dir,'missing','test.dcx'));assert.equal(await saved.directory('importCG'),dir);
});
