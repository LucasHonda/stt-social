import fs from 'node:fs/promises';import path from 'node:path';import {createHash} from 'node:crypto';import sharp from 'sharp';
import {ToolContext,EngineError} from './contracts';import {mediaPath} from './paths';import {runProcess} from './process';
export const isHeic=(file:string)=>/\.(heic|heif)$/i.test(file);
export async function prepareImageInput(file:string,ctx:ToolContext):Promise<string>{
 file=mediaPath(file);if(!isHeic(file))return file;
 const directory=mediaPath(ctx.workDir);await fs.mkdir(directory,{recursive:true});
 const header=await sharp(file,{limitInputPixels:100_000_000}).metadata();
 if(!header.width||!header.height||header.width*header.height>100_000_000)throw new EngineError('IMAGE_SIZE_LIMIT','HEIC exceeds supported pixel limit');
 const stat=await fs.stat(file),key=createHash('sha256').update(JSON.stringify([file,stat.size,stat.mtimeMs])).digest('hex');
 const output=mediaPath(path.join(directory,'heic-primary-'+key+'.png'));
 try{await fs.access(output);return output;}catch{}
 const temporary=mediaPath(path.join(directory,'heic-primary-'+key+'.partial.png'));
 try{
  // -p decodes the primary image, never the embedded thumbnail, depth map or burst companions.
  await runProcess('heif-thumbnailer',['-p','-s',String(Math.min(8192,Math.max(header.width,header.height))),file,temporary],{signal:ctx.signal,timeoutMs:120000});
  await sharp(temporary,{limitInputPixels:100_000_000,failOn:'warning'}).stats();await fs.rename(temporary,output);return output;
 }catch(e){await fs.rm(temporary,{force:true});throw e;}
}
export function livePhotoMetadata(tags:Record<string,unknown>,file:string){
 const value=tags.ContentIdentifier;if(typeof value!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value))return null;
 return{contentIdentifier:value.toLowerCase(),role:/\.mov$/i.test(file)?'MOTION':'STILL',source:'APPLE_CONTENT_IDENTIFIER'};
}
export async function readLivePhoto(file:string,ctx:ToolContext){
 if(!/\.(heic|heif|jpe?g|mov)$/i.test(file))return null;
 try{const result=await runProcess('exiftool',['-j','-ContentIdentifier',mediaPath(file)],{signal:ctx.signal,timeoutMs:20000});return livePhotoMetadata(JSON.parse(result.stdout)[0]||{},file);}
 catch(e){if(ctx.signal?.aborted)throw e;return null;}
}
