import { z } from 'zod';
import { ToolContext } from './contracts';
import { mediaPath } from './paths';
import { ffmpeg, runProcess } from './process';
import { outputPath } from './image';
const num=(min:number,max:number)=>z.number().finite().min(min).max(max);
const schemas:Record<string,z.ZodType>={
 trim_video:z.object({start:num(0,86400),end:num(0.001,86400)}).strict(),
 crop_video:z.object({width:num(2,8192).int(),height:num(2,8192).int(),x:num(0,8192).int().default(0),y:num(0,8192).int().default(0)}).strict(),
 resize_video:z.object({width:num(2,8192).int().multipleOf(2),height:num(2,8192).int().multipleOf(2),fit:z.enum(['cover','contain','crop','background_blur']).default('contain')}).strict(),
 rotate_video:z.object({angle:z.union([z.literal(90),z.literal(180),z.literal(270)])}).strict(),
 change_speed:z.object({speed:num(0.25,4)}).strict(),
 color_grade:z.object({preset:z.enum(['natural','warm_cinematic','travel_cinematic','travel_dynamic','documentary','minimal']).default('natural'),intensity:num(0,1).default(0.6)}).strict(),
 add_text:z.object({text:z.string().min(1).max(500),start:num(0,86400).default(0),end:num(0.01,86400),fontSize:num(8,200).int().default(48),position:z.enum(['top-center','center','bottom-center']).default('bottom-center')}).strict(),
 add_music:z.object({volume:num(0,2).default(0.25),ambientVolume:num(0,2).default(1)}).strict(),
 mix_audio:z.object({volume:num(0,2).default(1),ambientVolume:num(0,2).default(1)}).strict(),
 normalize_audio:z.object({integrated:num(-30,-5).default(-16)}).strict(),
 merge_clips:z.object({}).strict(),
 apply_transition:z.object({duration:num(0.05,5).default(0.5),offset:num(0,86400),type:z.enum(['fade','wipeleft','slideright','dissolve']).default('fade')}).strict()
};
export function videoPlan(name:string,inputs:string[],options:Record<string,unknown>):{args:string[];text?:string}{
 const schema=schemas[name];if(!schema)throw new Error('Unknown video operation');const o=schema.parse(options) as Record<string,any>;const n=['add_music','mix_audio','apply_transition'].includes(name)?2:name==='merge_clips'?inputs.length:1;
 if(inputs.length!==n||n<1||n>20)throw new Error(`Invalid input count for ${name}`);
 const args=inputs.flatMap(input=>['-i',input]);let vf='';let complex='';let maps:string[]=[];
 if(name==='trim_video'){if(o.end<=o.start)throw new Error('end must exceed start');args.push('-ss',String(o.start),'-t',String(o.end-o.start));}
 if(name==='crop_video')vf=`crop=${o.width}:${o.height}:${o.x}:${o.y}`;
 if(name==='resize_video')vf=['cover','crop'].includes(o.fit)?`scale=${o.width}:${o.height}:force_original_aspect_ratio=increase,crop=${o.width}:${o.height}`:`scale=${o.width}:${o.height}:force_original_aspect_ratio=decrease,pad=${o.width}:${o.height}:(ow-iw)/2:(oh-ih)/2`;
 if(name==='resize_video'&&o.fit==='background_blur'){vf='';complex=`[0:v]split=2[bg][fg];[bg]scale=${o.width}:${o.height}:force_original_aspect_ratio=increase,crop=${o.width}:${o.height},boxblur=20:2[back];[fg]scale=${o.width}:${o.height}:force_original_aspect_ratio=decrease[front];[back][front]overlay=(W-w)/2:(H-h)/2[v]`;maps=['-map','[v]','-map','0:a?'];}
 if(name==='rotate_video')vf=o.angle===180?'hflip,vflip':`transpose=${o.angle===90?1:2}`;
 if(name==='change_speed'){vf=`setpts=PTS/${o.speed}`;let s=o.speed;const rates:number[]=[];while(s>2){rates.push(2);s/=2;}while(s<0.5){rates.push(.5);s/=.5;}rates.push(s);args.push('-af',rates.map(x=>`atempo=${x}`).join(','));}
 if(name==='color_grade')vf=['warm_cinematic','travel_cinematic'].includes(o.preset)?`eq=contrast=${1+.05*o.intensity}:saturation=${1+.08*o.intensity},colorbalance=rs=${.04*o.intensity}:bs=${-.025*o.intensity}`:'null';
 if(name==='normalize_audio')args.push('-af',`loudnorm=I=${o.integrated}:TP=-1.5:LRA=11`);
 if(name==='add_text'){if(o.end<=o.start)throw new Error('Text end must exceed start');vf=`drawtext=textfile=overlay.txt:expansion=none:fontsize=${o.fontSize}:fontcolor=white:box=1:boxcolor=black@0.4:x=(w-text_w)/2:y=${o.position==='center'?'(h-text_h)/2':o.position==='top-center'?'h*0.1':'h*0.85'}:enable='between(t,${o.start},${o.end})'`;}
 if(name==='merge_clips'){complex=inputs.map((_,i)=>`[${i}:v]setpts=PTS-STARTPTS[v${i}];`).join('')+inputs.map((_,i)=>`[v${i}]`).join('')+`concat=n=${n}:v=1:a=0[v]`;maps=['-map','[v]'];}
 if(name==='apply_transition'){complex=`[0:v]settb=AVTB,setpts=PTS-STARTPTS[v0];[1:v]settb=AVTB,setpts=PTS-STARTPTS[v1];[v0][v1]xfade=transition=${o.type}:duration=${o.duration}:offset=${o.offset}[v]`;maps=['-map','[v]'];}
 if(name==='add_music'||name==='mix_audio'){complex=`[0:a]volume=${o.ambientVolume}[a0];[1:a]volume=${o.volume}[a1];[a0][a1]amix=inputs=2:duration=first:normalize=0[a]`;maps=['-map','0:v:0','-map','[a]'];}
 if(vf)args.push('-vf',vf);if(complex)args.push('-filter_complex',complex);args.push(...maps);
 return {args,text:name==='add_text'?o.text:undefined};
}
export async function videoOperation(name:string,inputs:string[],options:Record<string,unknown>,ctx:ToolContext){
 const checked=inputs.map(x=>mediaPath(x));const plan=videoPlan(name,checked,options);const output=await outputPath(ctx,'mp4');
 if(['merge_clips','apply_transition','add_music','mix_audio'].includes(name)){
  const probes=await Promise.all(checked.map(async input=>JSON.parse((await runProcess('ffprobe',['-v','error','-show_streams','-show_format','-of','json',input],{signal:ctx.signal})).stdout)));
  if(name==='add_music'||name==='mix_audio'){if(probes.some(p=>!p.streams.some((s:any)=>s.codec_type==='audio')))throw new Error('Audio mixing requires an audio stream in both inputs');}
  else {
   const video=probes.map(p=>p.streams.find((s:any)=>s.codec_type==='video'));if(video.some(v=>!v))throw new Error('Video stream required');
   if(video.some(v=>v.width!==video[0].width||v.height!==video[0].height||v.avg_frame_rate!==video[0].avg_frame_rate))throw new Error('Normalize clip geometry and FPS before merging/transitions');
   const durations=probes.map(p=>Number(p.format.duration));if(durations.some(d=>!Number.isFinite(d)||d<=0))throw new Error('Finite clip duration required');
   const audio=probes.map(p=>p.streams.some((s:any)=>s.codec_type==='audio'));
   let graph=checked.map((_,i)=>`[${i}:v]settb=AVTB,setpts=PTS-STARTPTS[v${i}];`+(audio[i]?`[${i}:a]aresample=48000,aformat=channel_layouts=stereo,asetpts=PTS-STARTPTS[a${i}];`:`anullsrc=r=48000:cl=stereo,atrim=duration=${durations[i]}[a${i}];`)).join('');
   if(name==='merge_clips')graph+=checked.map((_,i)=>`[v${i}][a${i}]`).join('')+`concat=n=${checked.length}:v=1:a=1[v][a]`;
   else{const duration=Number(options.duration??.5),offset=Number(options.offset);if(offset+duration>durations[0]||duration>durations[1]||Math.abs(offset-(durations[0]-duration))>.05)throw new Error('Transition offset must equal first clip duration minus transition duration');graph+=`[v0][v1]xfade=transition=${options.type??'fade'}:duration=${duration}:offset=${offset}[v];[a0][a1]acrossfade=d=${duration}[a]`;}
   plan.args=checked.flatMap(input=>['-i',input]).concat(['-filter_complex',graph,'-map','[v]','-map','[a]']);
  }
 }
 let cwd=mediaPath(ctx.workDir);
 if(plan.text!==undefined){const fs=await import('node:fs/promises');const path=await import('node:path');const {randomUUID}=await import('node:crypto');cwd=mediaPath(path.join(cwd,randomUUID()));await fs.mkdir(cwd);await fs.writeFile(mediaPath(path.join(cwd,'overlay.txt')),plan.text);}
 await ffmpeg([...plan.args,'-map_metadata','-1','-c:v','libx264','-preset','veryfast','-crf','20','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',output],{cwd,signal:ctx.signal,onProgress:ctx.onProgress});return {output,provider:'cpu'};
}

