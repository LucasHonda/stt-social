import fs from 'node:fs/promises';import path from 'node:path';import {mediaPath} from './paths';
export async function stageToolArtifacts(result:unknown,scratch:string,output:string,prefix:string):Promise<string[]>{
 const mapping=new Map<string,string>();
 async function collect(value:unknown):Promise<void>{
  if(typeof value==='string'&&value.startsWith(scratch+path.sep)){
   const file=mediaPath(value);if((await fs.stat(file)).isFile()&&!mapping.has(file))mapping.set(file,`artifact-${String(mapping.size+1).padStart(2,'0')}${path.extname(file)}`);
  }else if(Array.isArray(value))for(const item of value)await collect(item);
  else if(value&&typeof value==='object')for(const item of Object.values(value))await collect(item);
 }
 await collect(result);
 const rewrite=(value:unknown):unknown=>typeof value==='string'&&mapping.has(value)?prefix+'/'+mapping.get(value):Array.isArray(value)?value.map(rewrite):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([key,item])=>[key,rewrite(item)])):value;
 const names=['result.json',...mapping.values()];
 for(const [file,name]of mapping){if(name.endsWith('.json'))await fs.writeFile(path.join(output,name),JSON.stringify(rewrite(JSON.parse(await fs.readFile(file,'utf8'))),null,2));else await fs.copyFile(file,path.join(output,name));}
 await fs.writeFile(path.join(output,'result.json'),JSON.stringify(rewrite(result),null,2));
 return names;
}
