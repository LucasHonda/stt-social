import {prepareImageInput,isHeic} from './iphone-media';
export const editorialImageOptions={width:1080,height:1350,fit:'cover',quality:90};
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { z } from 'zod';
import { ToolContext } from './contracts';
import { mediaPath } from './paths';
export async function outputPath(ctx:ToolContext,extension:string):Promise<string>{ const dir=mediaPath(ctx.workDir);await fs.mkdir(dir,{recursive:true});return mediaPath(path.join(dir,`${randomUUID()}.${extension}`)); }
export async function inspectImage(file:string,ctx:ToolContext={workDir:path.dirname(file)}){const normalized=await prepareImageInput(file,ctx);const m=await sharp(mediaPath(normalized),{limitInputPixels:100_000_000}).metadata();let integrity=true;try{await sharp(mediaPath(normalized),{limitInputPixels:100_000_000,failOn:'warning'}).stats();}catch{integrity=false;}return {type:'image' as const,width:m.autoOrient?.width??m.width??null,height:m.autoOrient?.height??m.height??null,rotation:({3:180,6:90,8:270} as Record<number,number>)[m.orientation??1]??0,format:isHeic(file)?'heic':m.format,normalization:isHeic(file)?'LIBHEIF_PRIMARY_PNG':null,space:m.space,channels:m.channels,hasAlpha:m.hasAlpha,orientation:m.orientation,metadata:{hasExif:!!m.exif,hasIcc:!!m.icc},duration:null,hasAudio:false,integrity,compatible:!!m.width&&integrity,streams:[]};}
const options=z.object({width:z.number().int().min(1).max(8192).optional(),height:z.number().int().min(1).max(8192).optional(),fit:z.enum(['cover','contain','inside']).default('contain'),quality:z.number().int().min(1).max(100).default(90),left:z.number().int().min(0).optional(),top:z.number().int().min(0).optional(),brightness:z.number().min(0.1).max(3).default(1),saturation:z.number().min(0).max(3).default(1),contrast:z.number().min(0.1).max(3).default(1)}).strict();
export async function imageOperation(name:string,inputs:string[],raw:Record<string,unknown>,ctx:ToolContext):Promise<unknown>{
 const o=options.parse(raw);if(!inputs.length)throw new Error('At least one image required');
 if(name==='inspect_image'){if(inputs.length!==1)throw new Error('One image required');return inspectImage(inputs[0],ctx);}
 const carousel=name==='create_carousel';if(!carousel&&inputs.length!==1)throw new Error('One image required');if(inputs.length>20)throw new Error('Carousel limited to 20 images');
 if(carousel&&o.height!==undefined&&![1080,1350].includes(o.height))throw new Error('Carousel height must be 1080 or 1350');
 const files:string[]=[];
 for(const input of inputs){let p=sharp(await prepareImageInput(mediaPath(input),ctx),{limitInputPixels:100_000_000}).rotate().toColourspace('srgb');
 if(name==='crop_image'){if(o.left===undefined||o.top===undefined||!o.width||!o.height)throw new Error('Crop requires left, top, width and height');p=p.extract({left:o.left,top:o.top,width:o.width,height:o.height});}
 else if(['resize_image','generate_thumbnail','create_carousel'].includes(name)){if(name==='resize_image'&&!o.width&&!o.height)throw new Error('Resize requires width or height');p=p.resize({width:carousel?1080:o.width??(name==='generate_thumbnail'?480:undefined),height:carousel?o.height??1350:o.height,fit:o.fit,background:'#ffffff'});}
 else if(!['adjust_image','normalize_orientation'].includes(name))throw new Error('Unknown image operation');
 if(name==='adjust_image'||carousel)p=p.modulate({brightness:o.brightness,saturation:o.saturation}).linear(o.contrast,128*(1-o.contrast));
 const output=await outputPath(ctx,'jpg');await p.jpeg({quality:o.quality}).toFile(output);files.push(output);
 }
 if(carousel){const manifest={type:'carousel',width:1080,height:o.height??1350,files:files.map((file,index)=>({order:index+1,file})),metadataRemoved:true};const file=await outputPath(ctx,'json');await fs.writeFile(file,JSON.stringify(manifest,null,2));return {...manifest,manifest:file};}return {output:files[0],metadataRemoved:true};
}
