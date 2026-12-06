import fs from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {db} from './db';
import {storage,storageBase} from './storage';
import {mediaPath,safeRelative} from './paths';
import {inspectMedia} from './media';
import {EngineError} from './contracts';
import {ffmpeg} from './process';

export interface ArtifactPlan {type:string;media:{provider:string;path:string;sha256?:string}[];cover?:{provider:string;path:string;sha256?:string};options?:{transportRemux?:boolean}}
export interface PreparedArtifact {remote:string;path:string;sha256:string;size:number;info:any;sourceSha256?:string;sourceSize?:number;transport?:{operation:'lossless_remux';reason:'edit_lists';videoCodec:'copy';audioCodec:'copy';metadataRemoved:true}}
const fail=(message:string):never=>{throw new EngineError('INVALID_ARTIFACT',message);};
export async function artifactHash(file:string){const hash=createHash('sha256');for await(const chunk of createReadStream(file))hash.update(chunk);return hash.digest('hex');}
export function publicationJobId(id:string){if(!/^[a-zA-Z0-9_-]{1,90}$/.test(id))fail('Invalid publication identifier');return 'pub-'+id;}

export async function validateVideoContainer(file:string){
 const handle=await fs.open(file,'r');
 try{
  const size=(await handle.stat()).size;let moov=false,mdat=false,ftyp=false,atoms=0,editLists=false;
  const scan=async(start:number,end:number,nested=false):Promise<void>=>{
   let offset=start;
   while(offset<end){
    if(++atoms>10000||end-offset<8)fail('Invalid MP4 atom structure');
    const header=Buffer.alloc(16);await handle.read(header,0,Math.min(16,end-offset),offset);
    let bytes=header.readUInt32BE(0),headerSize=8;const type=header.toString('ascii',4,8);
    if(bytes===1){bytes=Number(header.readBigUInt64BE(8));headerSize=16;}else if(bytes===0)bytes=end-offset;
    if(!Number.isSafeInteger(bytes)||bytes<headerSize||offset+bytes>end)fail('Invalid MP4 atom size');
    if(type==='edts'||type==='elst')editLists=true;
    if(!nested){if(type==='ftyp')ftyp=true;if(type==='moov'){if(mdat)fail('Instagram video requires faststart moov');moov=true;}if(type==='mdat')mdat=true;}
    if(['moov','trak','edts'].includes(type))await scan(offset+headerSize,offset+bytes,true);
    offset+=bytes;
   }
  };
  await scan(0,size);if(!ftyp||!moov||!mdat)fail('MP4/MOV container incomplete');
  if(editLists)throw new EngineError('ARTIFACT_EDIT_LISTS','Instagram video contains edit lists; explicit options.transportRemux:true is required for lossless transport remux');
 }finally{await handle.close();}
}

/** Explicit transport-only stream copy; source bytes and remote provenance stay unchanged. */
export async function prepareVideoTransport(artifact:PreparedArtifact,plan:ArtifactPlan,directory:string,jobId:string):Promise<PreparedArtifact>{
 try{await validateVideoContainer(artifact.path);return artifact;}catch(error){
  if(!(error instanceof EngineError)||error.code!=='ARTIFACT_EDIT_LISTS'||plan.options?.transportRemux!==true)throw error;
 }
 const scratch=mediaPath(path.join(directory,'scratch'));await fs.mkdir(scratch,{recursive:true});
 const output=mediaPath(path.join(scratch,'transport-'+artifact.sha256+'.mp4'));
 await ffmpeg(['-i',artifact.path,'-map','0:v:0','-map','0:a?','-c','copy','-map_metadata','-1','-movflags','+faststart','-use_editlist','0',output]);
 const size=(await fs.stat(output)).size;if(size>artifact.size*2)fail('Transport remux exceeds reserved working budget');
 const remuxed:PreparedArtifact={...artifact,path:output,sha256:await artifactHash(output),size,info:await inspectMedia(output,{jobId,workDir:scratch}),sourceSha256:artifact.sha256,sourceSize:artifact.size,transport:{operation:'lossless_remux',reason:'edit_lists',videoCodec:'copy',audioCodec:'copy',metadataRemoved:true}};
 validateArtifactMedia(plan.type,remuxed);await validateVideoContainer(output);return remuxed;
}

/** Provenance-only dry run. Does not download or claim that remote media passed inspection. */
export async function describeArtifacts(plan:ArtifactPlan){
 if(!['PHOTO','REEL','CAROUSEL'].includes(plan.type))fail('Unsupported publication type');
 if(!Array.isArray(plan.media)||plan.media.length<1||plan.media.length>(plan.type==='CAROUSEL'?20:1)||(plan.type==='CAROUSEL'&&plan.media.length<2))fail('Invalid media count');
 if(plan.cover&&plan.type!=='REEL')fail('Cover only supported for reels');
 if(plan.type==='CAROUSEL'&&plan.media.some(m=>!/\.jpe?g$/i.test(m.path)))throw new EngineError('CAPABILITY_UNSUPPORTED','Mixed video carousels are declared in the domain but not executable by this version');
 const selected=[...plan.media,...(plan.cover?[plan.cover]:[])];
 const described=[];
 for(const source of selected){
  if(source.provider!=='mega')fail('Only private MEGA artifacts are supported');
  safeRelative(source.path);if(source.path.includes(':')||!source.path.startsWith('rendered/'))fail('Only final rendered artifacts may be published');
  const rows=(await db.query("SELECT id,result FROM media_jobs WHERE status='COMPLETED' AND result->'outputs' @> $1::jsonb",[JSON.stringify([{remote:source.path}])])).rows;
  if(rows.length!==1)fail('Artifact must belong to one completed media job');
  const row=rows[0],output=row.result.outputs.find((o:any)=>o.remote===source.path);
  if(source.sha256!==undefined&&source.sha256!==output.sha256)fail('Selected artifact differs from approved source checksum');
  if(!/^[a-f0-9]{64}$/.test(output.sha256)||!Number.isSafeInteger(output.bytes)||output.bytes<1||output.bytes>300_000_000||!/^.+\.(jpe?g|mp4|mov)$/i.test(source.path))fail('Invalid final media metadata');
  if(!/^[a-f0-9-]{36}$/i.test(row.id))fail('Invalid media job identity');
  const manifest=JSON.parse(await fs.readFile(path.join(storageBase,'state/jobs',row.id,'manifest.json'),'utf8'));
  const trusted=manifest.outputs?.find((o:any)=>o.remote===source.path);
  if(manifest.jobId!==row.id||!trusted||trusted.sha256!==output.sha256||trusted.bytes!==output.bytes)fail('Completed result and manifest disagree');
  described.push({remote:source.path,sha256:output.sha256 as string,size:output.bytes as number,sourceJobId:row.id as string});
 }
 return {media:described.slice(0,plan.media.length),...(plan.cover?{cover:described.at(-1)!}:{})};
}

/** Specs: Meta IG User Media reference, verified 2026-12-05. */
export function validateArtifactMedia(type:string,artifact:PreparedArtifact,cover=false){
 const i=artifact.info,w=Number(i.width),h=Number(i.height),ratio=w/h;
 if(!i.integrity||!i.compatible||!Number.isFinite(ratio)||w<=0||h<=0)fail('Media integrity or geometry invalid');
 if(i.type==='image'){
  if(i.format!=='jpeg'||artifact.size>8_000_000)fail('Instagram requires JPEG up to 8 MB');
  if(i.metadata?.hasExif)fail('Publication images must have EXIF/GPS metadata removed by the media engine');
  if(type==='REEL'&&!cover)fail('Reel requires video');
  if(!cover&&type!=='STORY'&&(ratio<.8||ratio>1.91||w<320||w>1440))fail('Image geometry outside Instagram specifications');
  return;
 }
 if(cover||type==='PHOTO'||type==='CAROUSEL'||i.type!=='video')fail(type==='CAROUSEL'?'Video carousel artifacts are not supported by this provider version':'This publication requires JPEG images');
 const video=i.streams?.find((s:any)=>s.codec_type==='video'),audio=i.streams?.filter((s:any)=>s.codec_type==='audio')??[];
 if(!/\.(mp4|mov)$/i.test(artifact.remote)||!['h264','hevc'].includes(i.codec)||!['yuv420p','yuvj420p'].includes(video?.pix_fmt)||!['progressive',undefined].includes(video?.field_order)||!Number.isFinite(i.fps)||Number(i.fps)<23||Number(i.fps)>60||w>1920||ratio<(type==='STORY'?.1:.01)||ratio>10||!Number.isFinite(i.duration)||i.duration<3||i.duration>(type==='STORY'?60:900)||artifact.size>(type==='STORY'?100_000_000:300_000_000)||Number(video?.bit_rate??i.bitrate)>25_000_000||audio.some((a:any)=>a.codec_name!=='aac'||Number(a.sample_rate)>48000||Number(a.channels)>2))fail('Video outside Instagram specifications');
}

export async function prepareArtifacts(publicationId:string,plan:ArtifactPlan){
 const jobId=publicationJobId(publicationId),description=await describeArtifacts(plan),all=[...description.media,...(description.cover?[description.cover]:[])];
 const stats=await storage<Record<string,{Size:number}|null>>({operation:'stat',paths:all.map(a=>a.remote)});
 for(const a of all)if(stats[a.remote]?.Size!==a.size)fail('Remote size differs from completed artifact');
 const reserved=await storage<{directory:string}>({operation:'reserve',jobId,bytes:all.reduce((n,a)=>n+a.size*3,0)});
 const prepared:PreparedArtifact[]=[];
 try{
  for(let index=0;index<all.length;index++){
   const a=all[index],download=await storage<{path:string}>({operation:'download',jobId,remote:a.remote,local:'inputs/'+index+path.extname(a.remote).toLowerCase()});
   const file=mediaPath(download.path),stat=await fs.stat(file);
   if(!stat.isFile()||stat.size!==a.size||await artifactHash(file)!==a.sha256)fail('Downloaded artifact integrity mismatch');
   let artifact:PreparedArtifact={...a,path:file,info:await inspectMedia(file,{jobId,workDir:reserved.directory})};
   validateArtifactMedia(plan.type,artifact,index>=plan.media.length);
   if(artifact.info.type==='video')artifact=await prepareVideoTransport(artifact,plan,reserved.directory,jobId);
   prepared.push(artifact);
  }
  return {jobId,media:prepared.slice(0,plan.media.length),...(plan.cover?{cover:prepared.at(-1)!}:{})};
 }catch(error){await cleanupArtifacts(publicationId).catch(()=>{});throw error;}
}
/** Caller revokes delivery tokens before cleanup; Toolkit retains anything not verified safe. */
export async function cleanupArtifacts(publicationId:string){return storage<{released:boolean;retained:string[]}>({operation:'cleanup-retained',jobId:publicationJobId(publicationId)});}
