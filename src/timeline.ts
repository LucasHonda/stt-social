import { z } from 'zod';
import { EngineError, ToolContext, RenderResult } from './contracts';
import { safeRelative, mediaPath } from './paths';
import type { MediaInfo } from './media';

const seconds=z.number().finite().min(0).max(3600);
const source=z.object({provider:z.literal('mega'),path:z.string().min(1).max(1024).refine(v=>{try{safeRelative(v);return !v.includes(':');}catch{return false;}},'Unsafe source path')}).strict();
const transition=z.object({type:z.enum(['cut','crossfade']).default('cut'),duration:z.number().finite().min(0).max(2).default(0)}).strict().default({type:'cut',duration:0});
const clip=z.object({id:z.string().min(1).max(100),source,start:seconds,end:seconds,speed:z.number().finite().min(.25).max(4).default(1),transition}).strict();
const output=z.object({format:z.literal('reel').default('reel'),width:z.number().int().min(128).max(2160).refine(n=>n%2===0),height:z.number().int().min(128).max(3840).refine(n=>n%2===0),fps:z.union([z.literal(24),z.literal(25),z.literal(30),z.literal(60)]).default(30),codec:z.literal('h264').default('h264'),container:z.literal('mp4').default('mp4'),fit:z.enum(['cover','contain','crop','background_blur']).default('cover'),videoBitrate:z.string().regex(/^(?:[1-9]|[12][0-9]|30)M$/).default('8M')}).strict();
export const timelineSchema=z.object({schemaVersion:z.literal('1.0'),projectId:z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),title:z.string().max(200).default(''),output,timeline:z.array(clip).min(1).max(50),colorGrading:z.object({preset:z.enum(['none','warm_cinematic','natural']).default('none'),intensity:z.number().finite().min(0).max(1).default(.5)}).strict().default({preset:'none',intensity:.5}),audio:z.object({ambientVolume:z.number().finite().min(0).max(2).default(1),musicVolume:z.number().finite().min(0).max(2).default(.25),normalize:z.boolean().default(false),music:source.optional()}).strict().default({ambientVolume:1,musicVolume:.25,normalize:false}),overlays:z.array(z.object({type:z.literal('text'),text:z.string().min(1).max(1000).refine(s=>!s.includes('\0')),start:seconds,end:seconds,position:z.enum(['top-center','center','bottom-center']).default('bottom-center'),fontSize:z.number().int().min(12).max(120).default(48)}).strict()).max(20).default([]),render:z.object({provider:z.enum(['auto','intel_vaapi','cpu']).default('auto'),fallback:z.boolean().default(true),cpuPreset:z.enum(['ultrafast','superfast','veryfast','faster','fast','medium']).default('veryfast'),crf:z.number().int().min(16).max(30).default(20)}).strict().default({provider:'auto',fallback:true,cpuPreset:'veryfast',crf:20})}).strict();
export type Timeline=z.infer<typeof timelineSchema>;
export function timelineDuration(t:Timeline):number{return t.timeline.reduce((sum,c)=>sum+(c.end-c.start)/c.speed-c.transition.duration,0);}
export function validateTimeline(input:unknown):Timeline{
 const result=timelineSchema.safeParse(input);
 if(!result.success)throw new EngineError('INVALID_TIMELINE',result.error.issues.map(x=>`${x.path.join('.')}: ${x.message}`).join('; '));
 const t=result.data,ids=new Set<string>();
 for(let i=0;i<t.timeline.length;i++){
  const c=t.timeline[i],d=(c.end-c.start)/c.speed;
  if(ids.has(c.id)||d<.1)throw new EngineError('INVALID_TIMELINE','Clip IDs must be unique; trims must have positive duration');ids.add(c.id);
  if((c.transition.type==='cut'&&c.transition.duration!==0)||(c.transition.type==='crossfade'&&c.transition.duration<=0)||(!i&&c.transition.type!=='cut'))throw new EngineError('INVALID_TRANSITION','First clip must cut; cuts have zero duration and crossfades positive duration');
  const previous=t.timeline[i-1];
  if(previous&&c.transition.duration>=Math.min(d,(previous.end-previous.start)/previous.speed-previous.transition.duration))throw new EngineError('INVALID_TRANSITION','Transition overlaps an entire clip or another transition');
 }
 const duration=timelineDuration(t);
 if(duration<.1||duration>600)throw new EngineError('INVALID_DURATION','Final duration must be between 0.1 and 600 seconds');
 for(const o of t.overlays)if(o.end<=o.start||o.end>duration)throw new EngineError('INVALID_OVERLAY','Overlay timestamps outside timeline');
 return t;
}
export function executionPlan(t:Timeline){
 const duration=timelineDuration(t),sources=[...new Set([...t.timeline.map(c=>c.source.path),...(t.audio.music?[t.audio.music.path]:[])])];
 return {schemaVersion:t.schemaVersion,duration,sources,requestedProvider:t.render.provider,estimatedOutputBytes:Math.ceil(duration*(Number.parseInt(t.output.videoBitrate)*1e6+192000)/8),estimatedWorkingBytes:Math.ceil(duration*t.output.width*t.output.height*t.output.fps*.1)+64*1024*1024,operations:t.timeline.map(c=>({id:c.id,trim:[c.start,c.end],speed:c.speed,fit:t.output.fit,transition:c.transition})),incompatibleOperations:[]};
}
export type TimelineInputs=Record<string,{path:string;info:MediaInfo}>;
export function validateTimelineInputs(t:Timeline,inputs:TimelineInputs):void{
 for(const input of Object.values(inputs))if(input.info.streams.some(s=>['smpte2084','arib-std-b67'].includes(String(s.color_transfer))))throw new EngineError('UNSUPPORTED_HDR','HDR inputs require a separate validated tone-mapping workflow');
 for(const c of t.timeline){const input=inputs[c.source.path];if(!input)throw new EngineError('MISSING_SOURCE',`Source missing: ${c.source.path}`);mediaPath(input.path);if(!input.info.compatible||input.info.integrity!==true||input.info.duration===null)throw new EngineError('INVALID_MEDIA','Source is corrupt or incompatible');if(c.end>input.info.duration+.02)throw new EngineError('INVALID_TRIM',`Trim exceeds inspected duration: ${c.id}`);}
 if(t.audio.music){const music=inputs[t.audio.music.path];if(!music||!music.info.hasAudio||music.info.integrity!==true)throw new EngineError('INVALID_MUSIC','Music must be inspected audio');mediaPath(music.path);}
}
export async function renderTimeline(t:Timeline,inputs:TimelineInputs,outputPath:string,ctx:ToolContext):Promise<RenderResult>{
 const timeline=validateTimeline(t);validateTimelineInputs(timeline,inputs);const target=mediaPath(outputPath);
 if(Object.values(inputs).some(input=>mediaPath(input.path)===target))throw new EngineError('ORIGINAL_OVERWRITE','Render output must differ from all source files');
 const { renderCompiledTimeline }=await import('./providers');
 return renderCompiledTimeline(timeline,inputs,outputPath,ctx);
}
