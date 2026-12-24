// Per-picker directory preferences, persisted separately from project data.
import fs from 'node:fs/promises';
import path from 'node:path';
export class DialogMemory {
 constructor(file){this.file=file;this.entries={};this.pending=Promise.resolve()}
 async load(){try{const value=JSON.parse((await fs.readFile(this.file,'utf8')).replace(/^\uFEFF/,''));if(value&&typeof value==='object'&&!Array.isArray(value))this.entries=value}catch{}return this}
 async directory(purpose,fallback){
  for(const stored of [this.entries[purpose],fallback]){
   if(typeof stored!=='string'||!path.isAbsolute(stored))continue;
   let dir=stored;
   for(;;){try{if((await fs.stat(dir)).isDirectory())return dir}catch{}const parent=path.dirname(dir);if(parent===dir)break;dir=parent}
  }
 }
 async remember(purpose,selected,directory=false){
  if(!selected)return;
  this.entries[purpose]=directory?path.resolve(selected):path.dirname(path.resolve(selected));
  const snapshot=JSON.stringify(this.entries,null,2);
  this.pending=this.pending.catch(()=>{}).then(async()=>{
   await fs.mkdir(path.dirname(this.file),{recursive:true});
   const tmp=this.file+'.'+crypto.randomUUID()+'.tmp';await fs.writeFile(tmp,snapshot,'utf8');await fs.rename(tmp,this.file);
  });
  await this.pending;
 }
}
