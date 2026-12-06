import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { EngineError, RenderCapabilities, RenderProvider, RenderRequest, RenderResult, ToolContext } from './contracts';
import { ffmpeg } from './process';
import { mediaPath } from './paths';
import { Timeline, TimelineInputs, timelineDuration } from './timeline';

/** Filter text contains only generated file names and validated numbers/enums. */
export function compileTimeline(t:Timeline,inputs:TimelineInputs,textFiles:string[]):string[]{
 const args:string[]=[],filters:string[]=[];
 const {width:w,height:h,fps,fit}=t.output;
 const duration=timelineDuration(t);
 for(const c of t.timeline)args.push('-i',inputs[c.source.path].path);
 if(t.audio.music)args.push('-stream_loop','-1','-i',inputs[t.audio.music.path].path);
 for(let i=0;i<t.timeline.length;i++){
  const c=t.timeline[i],d=(c.end-c.start)/c.speed;
  const base=`[${i}:v:0]trim=start=${c.start}:end=${c.end},setpts=(PTS-STARTPTS)/${c.speed},fps=${fps},scale=iw*sar:ih,setsar=1`;
  const cover=`scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h}`;
  const contain=`scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:color=black`;
  if(fit==='background_blur'){
   filters.push(`${base},split=2[bg${i}][fg${i}]`,`[bg${i}]${cover},boxblur=20:2[b${i}]`,`[fg${i}]scale=${w}:${h}:force_original_aspect_ratio=decrease[f${i}]`,`[b${i}][f${i}]overlay=(W-w)/2:(H-h)/2,setsar=1,format=yuv420p,settb=AVTB[v${i}]`);
  }else filters.push(`${base},${fit==='contain'?contain:cover},setsar=1,format=yuv420p,settb=AVTB[v${i}]`);
  if(inputs[c.source.path].info.hasAudio){
   const tempo:number[]=[];let speed=c.speed;while(speed>2){tempo.push(2);speed/=2;}while(speed<.5){tempo.push(.5);speed/=.5;}tempo.push(speed);
   filters.push(`[${i}:a:0]atrim=start=${c.start}:end=${c.end},asetpts=PTS-STARTPTS,${tempo.map(n=>`atempo=${n}`).join(',')},aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,apad,atrim=duration=${d}[a${i}]`);
  }else filters.push(`anullsrc=r=48000:cl=stereo,atrim=duration=${d},asetpts=PTS-STARTPTS[a${i}]`);
 }
 let video='v0',audio='a0',elapsed=(t.timeline[0].end-t.timeline[0].start)/t.timeline[0].speed;
 for(let i=1;i<t.timeline.length;i++){
  const c=t.timeline[i],d=(c.end-c.start)/c.speed,fade=c.transition.duration;
  if(c.transition.type==='crossfade')filters.push(`[${video}][v${i}]xfade=transition=fade:duration=${fade}:offset=${elapsed-fade}[vc${i}]`,`[${audio}][a${i}]acrossfade=d=${fade}:c1=tri:c2=tri[ac${i}]`);
  else filters.push(`[${video}][v${i}]concat=n=2:v=1:a=0[vc${i}]`,`[${audio}][a${i}]concat=n=2:v=0:a=1[ac${i}]`);
  elapsed+=d-fade;video=`vc${i}`;audio=`ac${i}`;
 }
 const vfilters:string[]=[];
 if(t.colorGrading.preset==='warm_cinematic')vfilters.push(`eq=contrast=${1+.08*t.colorGrading.intensity}:saturation=${1+.08*t.colorGrading.intensity}`,`colorbalance=rs=${.05*t.colorGrading.intensity}:bs=${-.04*t.colorGrading.intensity}`);
 if(t.colorGrading.preset==='natural')vfilters.push(`eq=contrast=${1+.03*t.colorGrading.intensity}:saturation=${1+.03*t.colorGrading.intensity}`);
 t.overlays.forEach((o,i)=>{
  if(!/^[a-zA-Z0-9_-]+\.txt$/.test(textFiles[i]||''))throw new EngineError('INVALID_OVERLAY','Expected generated text file name');
  const y=o.position==='center'?'(h-text_h)/2':o.position==='top-center'?'h*0.08':'h*0.88-text_h';
  vfilters.push(`drawtext=textfile=${textFiles[i]}:expansion=none:fontcolor=white:fontsize=${o.fontSize}:box=1:boxcolor=black@0.4:boxborderw=12:x=(w-text_w)/2:y=${y}:enable='gte(t,${o.start})*lt(t,${o.end})'`);
 });
 filters.push(`[${video}]${vfilters.length?vfilters.join(',')+',':''}format=yuv420p[vout]`);
 filters.push(`[${audio}]volume=${t.audio.ambientVolume}[ambient]`);
 let finalAudio='ambient';
 if(t.audio.music){filters.push(`[${t.timeline.length}:a:0]atrim=duration=${duration},asetpts=PTS-STARTPTS,aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${t.audio.musicVolume}[music]`,`[ambient][music]amix=inputs=2:duration=first:normalize=0[mixed]`);finalAudio='mixed';}
 filters.push(`[${finalAudio}]${t.audio.normalize?'loudnorm=I=-16:TP=-1.5:LRA=11,':''}aresample=48000[aout]`);
 args.push('-filter_complex',filters.join(';'),'-map','[vout]','-map','[aout]','-t',String(duration),'-r',String(fps),'-c:a','aac','-b:a','192k','-ar','48000','-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-map_metadata','-1','-movflags','+faststart');
 return args;
}

/** Narrow hardware graph: no CPU video filters and no aspect-ratio changes. */
export function compileIntelFastPath(t:Timeline,inputs:TimelineInputs):string[]|undefined{
 if(t.timeline.length!==1||t.timeline[0].speed!==1||t.overlays.length||t.audio.music||t.colorGrading.preset!=='none')return;
 const c=t.timeline[0],input=inputs[c.source.path],info=input.info,v=info.streams.find(s=>s.codec_type==='video');
 if(!v||info.rotation!==0||!info.width||!info.height||info.width*t.output.height!==info.height*t.output.width)return;
 if(!['h264','hevc'].includes(v.codec_name)||!['yuv420p','nv12'].includes(v.pix_fmt)||!['1:1','1/1'].includes(v.sample_aspect_ratio)||['smpte2084','arib-std-b67'].includes(v.color_transfer))return;
 const d=c.end-c.start;
 const audio=`${info.hasAudio?'[0:a:0]':'anullsrc=r=48000:cl=stereo,'}atrim=duration=${d},asetpts=PTS-STARTPTS,aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=${t.audio.ambientVolume},${t.audio.normalize?'loudnorm=I=-16:TP=-1.5:LRA=11,':''}apad,atrim=duration=${d}[aout]`;
 return ['-hwaccel','vaapi','-hwaccel_output_format','vaapi','-ss',String(c.start),'-i',input.path,'-filter_complex',audio,'-map','0:v:0','-map','[aout]','-vf',`scale_vaapi=w=${t.output.width}:h=${t.output.height}:format=nv12:out_color_matrix=bt709:out_color_primaries=bt709:out_color_transfer=bt709:out_range=limited`,'-t',String(d),'-r',String(t.output.fps),'-c:a','aac','-b:a','192k','-ar','48000','-map_metadata','-1','-movflags','+faststart'];
}
// Only requests constructed by this module can opt into hardware decoding.
const fastPathRequests=new WeakMap<RenderRequest,string[]>();

export function isHardwareAvailabilityError(error:unknown):boolean{
 if(!(error instanceof EngineError)||!['PROCESS_FAILED','HARDWARE_UNAVAILABLE'].includes(error.code))return false;
 if(error.code==='HARDWARE_UNAVAILABLE')return true;
 const message=error.message;
 // FFmpeg 8 appends generic "Invalid argument" even to a missing VA display.
 if(/no VA display|device creation failed|failed to set value.*option ['"]vaapi_device/i.test(message))return true;
 if(/invalid data|invalid argument|no such filter|error (?:initializing|reinitializing) filters|impossible to convert|corrupt|moov atom|error opening input/i.test(message))return false;
 return /no VA display|failed to (?:initiali[sz]e|create).*VAAPI|device (?:creation|setup) failed|permission denied.*renderD|failed to open.*(?:renderD|vaapi)|(?:vaapi|libva).*driver.*(?:failed|not found)|hardware device.*(?:unavailable|not found)/i.test(message);
}
export async function selectProvider(requested:'auto'|'intel_vaapi'|'cpu',fallback:boolean,intel:RenderProvider,cpu:RenderProvider):Promise<RenderProvider>{
 if(requested==='cpu')return cpu;
 if(await intel.isAvailable())return intel;
 if(fallback)return cpu;
 throw new EngineError('HARDWARE_UNAVAILABLE','Intel VAAPI did not pass the real encode probe',true);
}

abstract class BaseProvider implements RenderProvider {
 abstract name:'cpu'|'intel_vaapi';
 protected active=new Map<string,AbortController>();
 private capability?:{at:number;value:Promise<RenderCapabilities>};
 protected abstract probe():Promise<void>;
 abstract render(request:RenderRequest):Promise<RenderResult>;
 async detectCapabilities():Promise<RenderCapabilities>{
  if(!this.capability||Date.now()-this.capability.at>60_000)this.capability={at:Date.now(),value:(async()=>{
   try{await this.probe();return {name:this.name,available:true,validated:true,acceleration:this.name==='intel_vaapi'?['encode']:[],...(this.name==='intel_vaapi'?{device:'/dev/dri/renderD128'}:{})};}
   catch(error){return {name:this.name,available:false,validated:false,acceleration:[],reason:error instanceof Error?error.message:'Probe failed',...(this.name==='intel_vaapi'?{device:'/dev/dri/renderD128'}:{})};}
  })()};
  return this.capability.value;
 }
 async isAvailable(){return (await this.detectCapabilities()).available;}
 async cancel(jobId:string):Promise<void>{this.active.get(jobId)?.abort();}
 protected async execute(request:RenderRequest,args:string[]):Promise<RenderResult>{
  mediaPath(request.output);mediaPath(request.context.workDir);
  if(this.active.has(request.jobId))throw new EngineError('JOB_RUNNING','Provider already rendering job');
  const controller=new AbortController();this.active.set(request.jobId,controller);
  const signal=request.context.signal?AbortSignal.any([controller.signal,request.context.signal]):controller.signal;
  try{
   const configured=Number(process.env.RENDER_TIMEOUT_MS||0);
   const timeoutMs=configured>0?Math.min(3_600_000,Math.max(1000,configured)):Math.min(3_600_000,Math.max(120_000,request.duration*30_000));
   const result=await ffmpeg([...args,'-progress','pipe:1','-nostats',request.output],{cwd:request.context.workDir,signal,duration:request.duration,onProgress:request.context.onProgress,timeoutMs,env:{...process.env,LIBVA_DRIVER_NAME:'i965'}});
   return {provider:this.name,output:request.output,duration:request.duration,seconds:result.seconds,acceleration:this.name==='intel_vaapi'?['encode']:[]};
  }catch(error){if(this.name==='intel_vaapi'&&isHardwareAvailabilityError(error))throw new EngineError('HARDWARE_UNAVAILABLE',(error as Error).message,true);throw error;}
  finally{this.active.delete(request.jobId);}
 }
}
export class LocalCPUProvider extends BaseProvider {
 name='cpu' as const;
 protected async probe(){await ffmpeg(['-v','error','-f','lavfi','-i','color=s=128x128:r=10:d=0.2','-c:v','libx264','-threads','2','-f','null','-'],{timeoutMs:20_000});}
 async render(request:RenderRequest){return this.execute(request,[...request.args,'-c:v','libx264','-threads','2','-pix_fmt','yuv420p']);}
}
export class IntelVAAPIProvider extends BaseProvider {
 name='intel_vaapi' as const;
 protected async probe(){await ffmpeg(['-v','error','-vaapi_device','/dev/dri/renderD128','-f','lavfi','-i','color=s=128x128:r=10:d=0.2','-vf','format=nv12,hwupload','-c:v','h264_vaapi','-f','null','-'],{timeoutMs:20_000,env:{...process.env,LIBVA_DRIVER_NAME:'i965'}});}
 async render(request:RenderRequest){
  const fast=fastPathRequests.get(request);
  if(fast){const result=await this.execute(request,['-vaapi_device','/dev/dri/renderD128',...fast,'-c:v','h264_vaapi','-profile:v','high']);return {...result,acceleration:['decode','scale','encode']};}
  const args=[...request.args],graphIndex=args.indexOf('-filter_complex');
  if(graphIndex<0||!args[graphIndex+1].includes('[vout]'))throw new EngineError('INVALID_RENDER_REQUEST','Expected internally compiled timeline graph');
  args[graphIndex+1]+=';[vout]format=nv12,hwupload[hwout]';
  for(let i=0;i<args.length-1;i++)if(args[i]==='-map'&&args[i+1]==='[vout]')args[i+1]='[hwout]';
  return this.execute(request,['-vaapi_device','/dev/dri/renderD128',...args,'-c:v','h264_vaapi','-profile:v','high']);
 }
}
const intelProvider=new IntelVAAPIProvider(),cpuProvider=new LocalCPUProvider();
export async function getProviders():Promise<RenderCapabilities[]>{return Promise.all([intelProvider.detectCapabilities(),cpuProvider.detectCapabilities()]);}
export async function renderCompiledTimeline(t:Timeline,inputs:TimelineInputs,output:string,ctx:ToolContext):Promise<RenderResult>{
 mediaPath(ctx.workDir);await fs.mkdir(ctx.workDir,{recursive:true});
 const textFiles=t.overlays.map(()=>`overlay-${randomUUID()}.txt`),files=textFiles.map(name=>path.join(ctx.workDir,name));
 try{
  for(let i=0;i<files.length;i++)await fs.writeFile(files[i],t.overlays[i].text,{flag:'wx',mode:0o600});
  const provider=await selectProvider(t.render.provider,t.render.fallback,intelProvider,cpuProvider);
  const base=compileTimeline(t,inputs,textFiles),bitrate=t.output.videoBitrate;
  const args=[...base,'-b:v',bitrate,'-maxrate',bitrate,'-bufsize',`${Number.parseInt(bitrate)*2}M`];
  const request:RenderRequest={jobId:ctx.jobId||randomUUID(),args,output,duration:timelineDuration(t),context:ctx};
  const fast=compileIntelFastPath(t,inputs);
  if(fast)fastPathRequests.set(request,[...fast,'-b:v',bitrate,'-maxrate',bitrate,'-bufsize',`${Number.parseInt(bitrate)*2}M`]);
  const cpuRequest={...request,args:[...args,'-preset',t.render.cpuPreset,'-crf',String(t.render.crf)]};
  if(provider.name==='cpu'){
   const result=await cpuProvider.render(cpuRequest);
   if(t.render.provider!=='cpu')result.fallbackFrom='intel_vaapi';
   return result;
  }
  try{return await provider.render(request);}
  catch(error){if(!t.render.fallback||!isHardwareAvailabilityError(error))throw error;const result=await cpuProvider.render(cpuRequest);return {...result,fallbackFrom:'intel_vaapi'};}
 }finally{await Promise.all(files.map(file=>fs.rm(file,{force:true})));}
}
export async function cancelRender(jobId:string){await Promise.all([intelProvider.cancel(jobId),cpuProvider.cancel(jobId)]);}
