import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { Job } from 'bullmq';
import { db, state, log } from './db';
import { storage, storageBase } from './storage';
import { EngineError, ToolContext, RenderResult } from './contracts';
import { JobRequest, parseJobRequest } from './job-contracts';
import { validateTimeline, renderTimeline, executionPlan, timelineDuration, Timeline } from './timeline';
import { inspectMedia, extractFrames, detectScenes, analyzeMediaQuality, invokeMediaTool, MediaInfo } from './media';
import { imageOperation } from './image';
import { mediaPath } from './paths';
import { assertResources } from './resources';
import { stageToolArtifacts } from './tool-artifacts';

async function sha(file:string){const hash=createHash('sha256');for await(const data of createReadStream(file))hash.update(data);return hash.digest('hex');}
async function exists(file:string){try{await fs.access(file);return true;}catch{return false;}}
async function writeOnce(file:string,value:unknown){try{await fs.writeFile(file,JSON.stringify(value,null,2),{flag:'wx',mode:0o600});}catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e;}}
async function tree(directory:string):Promise<string[]>{const files:string[]=[];for(const entry of await fs.readdir(directory,{withFileTypes:true})){const full=mediaPath(path.join(directory,entry.name));if(entry.isSymbolicLink())throw new EngineError('INVALID_PATH','Symlink in job cache');if(entry.isDirectory())files.push(...await tree(full));else if(entry.isFile())files.push(full);}return files;}
export async function executeJob(job:Job,externalSignal:AbortSignal){
 const quotaController=new AbortController();const signal=AbortSignal.any([externalSignal,quotaController.signal]);
 const id=job.id!;const started=Date.now();
 const record=(await db.query('SELECT * FROM media_jobs WHERE id=$1',[id])).rows[0];
 if(!record)throw new EngineError('JOB_NOT_FOUND','Unknown job');
 if(record.cancel_requested||record.status==='CANCELLED')throw new EngineError('CANCELLED','Job cancelled');
 if(record.status==='COMPLETED')return record.result;
 // Upload verification is durable before cleanup: recover that checkpoint, not a new render.
 if(record.result?.outputs?.length&&record.result.cleanup?.completed===false){
  await state(id,'UPLOADING',{resume:'verified-publication-cleanup'});
  await db.query("UPDATE media_jobs SET step='CLEANUP' WHERE id=$1",[id]);
  const cleanup=await storage<{released:boolean;retained:string[]}>({operation:'cleanup-retained',jobId:id},signal);
  if(!cleanup.released)throw new EngineError('CACHE_RETAINED','Published output is safe; unverified cache needs review');
  const result=record.result;result.cleanup.completed=true;
  await db.query("UPDATE media_jobs SET status='COMPLETED',step='COMPLETED',progress=100,result=$2,completed_at=now() WHERE id=$1",[id,result]);
  await log(id,{state:'COMPLETED',resume:'verified-publication-cleanup'});return result;
 }
 if(Number(record.attempts_since_retry||0)>=3)throw new EngineError('RETRY_EXHAUSTED','Maximum processing attempts reached; explicit retry required');
 assertResources();
 const request=parseJobRequest(record.request),timeline=request.type==='reel'?validateTimeline(request.timeline):null;
 const sources=timeline?executionPlan(timeline).sources:(request as Exclude<JobRequest,{type:'reel'}>).sources;
 await db.query('UPDATE media_jobs SET attempts=attempts+1,attempts_since_retry=attempts_since_retry+1,started_at=COALESCE(started_at,now()),error=NULL,progress=NULL WHERE id=$1',[id]);
 await state(id,'PREPARING');
 const stats=await storage<Record<string,{Size:number}|null>>({operation:'stat',paths:sources},signal);
 for(const remote of sources)if(!stats[remote]||stats[remote]!.Size<=0)throw new EngineError('SOURCE_NOT_FOUND','Source missing or empty: '+remote);
 const inputBytes=sources.reduce((n,p)=>n+stats[p]!.Size,0);
 const estimate=timeline?executionPlan(timeline):null;
 const budget=Math.ceil(inputBytes*3+(estimate?estimate.estimatedOutputBytes*3+estimate.estimatedWorkingBytes:512*1024**2));
 const reservation=await storage<{directory:string}>({operation:'reserve',jobId:id,bytes:budget},signal);
 const root=reservation.directory,inputsDir=path.join(root,'inputs'),outputsDir=path.join(root,'outputs'),scratchDir=path.join(root,'scratch');
 await Promise.all([inputsDir,outputsDir,scratchDir].map(dir=>fs.mkdir(mediaPath(dir),{recursive:true})));
 let quotaError:EngineError|undefined,checkingQuota=false;
 const storagePolicy=JSON.parse(await fs.readFile(storageBase+'/config/storage.json','utf8'));
 const monitor=setInterval(async()=>{if(checkingQuota)return;checkingQuota=true;try{const files=await tree(root);const sizes=await Promise.all(files.map(f=>fs.stat(f).then(s=>s.size).catch(()=>0)));const disk=await fs.statfs(storageBase+'/cache');if(sizes.reduce((a,b)=>a+b,0)>budget||disk.bavail*disk.bsize<storagePolicy.minimumFreeBytes){quotaError=new EngineError('CAPACITY','Render exceeded reserved cache or free-space policy');quotaController.abort();}}catch{quotaError=new EngineError('CACHE_MONITOR','Cannot verify active job storage safety',true);quotaController.abort();}finally{checkingQuota=false;}},1000);monitor.unref();
 try{
 const infos:Record<string,{path:string;info:MediaInfo;sha256:string}>={};
 let lastProgress=0;
 const context:ToolContext={workDir:scratchDir,jobId:id,signal,onProgress:p=>{if(Date.now()-lastProgress<500)return;lastProgress=Date.now();void db.query('UPDATE media_jobs SET progress=$2 WHERE id=$1',[id,p.percent??null]).catch(()=>{});void job.updateProgress(p).catch(()=>{});}};
 await state(id,'DOWNLOADING');
 for(let index=0;index<sources.length;index++){
  await state(id,'DOWNLOADING',{source:sources[index]});
  const remote=sources[index],name='inputs/'+String(index).padStart(2,'0')+path.extname(remote).toLowerCase();
  const local=await storage<{path:string}>({operation:'download',jobId:id,remote,local:name},signal);
  await state(id,'INSPECTING',{source:remote});
  const info=await inspectMedia(local.path,context);
  if(!info.integrity||(!info.compatible&&info.type!=='audio'))throw new EngineError('INVALID_MEDIA','Corrupt or unsupported source: '+remote);
  infos[remote]={path:local.path,info,sha256:await sha(local.path)};
 }
 const targetPrefix=record.output_prefix;
 let rendering:RenderResult|null=null,analysis:unknown=null,outputNames:string[]=[];
 if(timeline){
  await state(id,'ANALYZING');
  const sourceAnalysis=[];
  for(const remote of sources.filter(p=>timeline.timeline.some(c=>c.source.path===p))){
   const media=infos[remote];
   const frames=await extractFrames(media.path,{maxFrames:2,width:320,contactSheet:true},context);
   const scenes=await detectScenes(media.path,{representativeFrames:false},context);
   sourceAnalysis.push({remote,frames:frames.frames.map(f=>({timestamp:f.timestamp})),scenes:scenes.scenes});
  }
  analysis=sourceAnalysis;
  const output=path.join(outputsDir,'reel.mp4'),providerFile=path.join(scratchDir,'provider.json');
  await state(id,'RENDERING');
  if(await exists(output)&&await exists(providerFile))rendering=JSON.parse(await fs.readFile(providerFile,'utf8'));
  else{
   const partial=path.join(scratchDir,'render-partial.mp4');
   rendering=await renderTimeline(timeline,infos,partial,context);
   const info=await inspectMedia(partial,context);
   validateReel(info,timeline);
   await fs.rename(partial,output);rendering.output=output;await fs.writeFile(providerFile,JSON.stringify(rendering));
  }
  await state(id,'VALIDATING');
  await db.query('UPDATE media_jobs SET used_provider=$2 WHERE id=$1',[id,rendering!.provider]);
  validateReel(await inspectMedia(output,context),timeline);
  const quality=await analyzeMediaQuality(output,context);
  if('signals' in quality&&Array.isArray(quality.signals?.blackSegments)&&quality.signals.blackSegments.some((b:any)=>b.duration>.15))throw new EngineError('OUTPUT_BLACK','Unexpected black segment in final render');
  await writeOnce(path.join(scratchDir,'quality.json'),quality);
  const thumbnail=path.join(outputsDir,'thumbnail.jpg');
  if(!await exists(thumbnail)){const frames=await extractFrames(output,{timestamps:[Math.min(1,timelineDuration(timeline)/2)],maxFrames:1,width:1080},context);await fs.copyFile(frames.frames[0].file,thumbnail);}
  await writeOnce(path.join(outputsDir,'timeline.json'),timeline);
  outputNames=['reel.mp4','thumbnail.jpg','timeline.json'];
 }else if(request.type==='carousel'){
  await state(id,'RENDERING');
  for(let i=0;i<sources.length;i++){
   const dest=path.join(outputsDir,String(i+1).padStart(2,'0')+'.jpg');
   if(!await exists(dest)){
    const result=await imageOperation('create_carousel',[infos[sources[i]].path],{...request.options,height:request.options.height??1350,saturation:request.options.saturation??1.02},context) as {files:{file:string}[]};
    await fs.copyFile(result.files[0].file,dest);
   }
   const info=await inspectMedia(dest,context);if(!info.integrity||info.width!==1080||![1080,1350].includes(info.height!))throw new EngineError('INVALID_OUTPUT','Invalid carousel dimensions');
   outputNames.push(path.basename(dest));
  }
 }else if(request.type==='tool'){
  await state(id,request.tool==='inspect_media'?'INSPECTING':'ANALYZING');
  const checkpoint=path.join(scratchDir,'tool-checkpoint.json');
  if(await exists(checkpoint))outputNames=JSON.parse(await fs.readFile(checkpoint,'utf8'));
  else{
   const result=await invokeMediaTool(request.tool,sources.map(p=>infos[p].path),request.options,context);
   outputNames=await stageToolArtifacts(result,scratchDir,outputsDir,targetPrefix);
   await fs.writeFile(checkpoint,JSON.stringify(outputNames));
  }
 }
 const outputs=[];
 for(const name of outputNames){const file=path.join(outputsDir,name);outputs.push({name,remote:targetPrefix+'/'+name,bytes:(await fs.stat(file)).size,sha256:await sha(file)});}
 const manifest={schemaVersion:'1.0',jobId:id,createdAt:record.created_at,payloadHash:record.payload_hash,type:request.type,provider:rendering?.provider??'sharp_or_ffmpeg_cpu',acceleration:rendering?.acceleration??[],render:rendering,sources:sources.map(remote=>({remote,sha256:infos[remote].sha256,duration:infos[remote].info.duration,width:infos[remote].info.width,height:infos[remote].info.height,rotation:infos[remote].info.rotation,codec:infos[remote].info.codec})),timeline:timeline??undefined,analysis,outputs,resources:{elapsedSeconds:(Date.now()-started)/1000,workerRssBytes:process.memoryUsage().rss},metadataRemoved:true};
 const manifestFile=path.join(outputsDir,'manifest.json');await writeOnce(manifestFile,manifest);outputNames.push('manifest.json');
 await fs.mkdir(storageBase+'/state/jobs/'+id,{recursive:true});
 await fs.copyFile(manifestFile,storageBase+'/state/jobs/'+id+'/manifest.json');
 if(timeline)await fs.copyFile(path.join(outputsDir,'timeline.json'),storageBase+'/state/jobs/'+id+'/timeline.json');
 await state(id,'UPLOADING');
 for(const name of outputNames)await storage({operation:'upload',jobId:id,local:'outputs/'+name,remote:targetPrefix+'/'+name},signal);
 const result={...manifest,outputs:[...outputs,{name:'manifest.json',remote:targetPrefix+'/manifest.json',bytes:(await fs.stat(manifestFile)).size,sha256:await sha(manifestFile)}],cleanup:{completed:false}};
 await db.query('UPDATE media_jobs SET result=$2,used_provider=$3,resources=$4 WHERE id=$1',[id,result,rendering?.provider??'cpu',manifest.resources]);
 const cleanupNames=[...sources.map((p,i)=>'inputs/'+String(i).padStart(2,'0')+path.extname(p).toLowerCase()),...outputNames.map(n=>'outputs/'+n)];
 await log(id,{step:'CLEANUP',files:cleanupNames.length});
 await db.query("UPDATE media_jobs SET step='CLEANUP' WHERE id=$1",[id]);
 await storage({operation:'cleanup',jobId:id,files:cleanupNames},signal);
 const scratch=(await tree(scratchDir)).map(file=>path.relative(root,file).split(path.sep).join('/'));
 await storage({operation:'discard-derived',jobId:id,files:scratch},signal);
 await storage({operation:'release',jobId:id},signal);
 result.cleanup.completed=true;
 await db.query("UPDATE media_jobs SET status='COMPLETED',step='COMPLETED',progress=100,result=$2,completed_at=now() WHERE id=$1",[id,result]);
 await log(id,{state:'COMPLETED',provider:result.provider});
 return result;
 }catch(error){if(quotaError)throw quotaError;throw error;}finally{clearInterval(monitor);}
}
export function validateReel(info:MediaInfo,timeline:Timeline){
 const video=info.streams.find(s=>s.codec_type==='video');
 if(!info.integrity||info.width!==timeline.output.width||info.height!==timeline.output.height||info.codec!=='h264'||!info.hasAudio||Math.abs(Number(info.fps)-timeline.output.fps)>.01||video?.pix_fmt!=='yuv420p'||info.duration===null||Math.abs(info.duration-timelineDuration(timeline))>.15)throw new EngineError('INVALID_OUTPUT','Output geometry, duration, codec, pixel format, FPS, audio or integrity differs from timeline');
}
