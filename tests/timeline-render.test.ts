import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {ffmpeg,runProcess} from '../src/process';
import {validateTimeline,renderTimeline} from '../src/timeline';
import {inspectMedia} from '../src/media';
test('cut joins normalize square pixels after rounded scaling for every fit',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'stt-sar-')),oldRoot=process.env.CACHE_ROOT;process.env.CACHE_ROOT=dir;
 try{
  const ctx={workDir:path.join(dir,'work')};await fs.mkdir(ctx.workDir);const inputs:any={};
  for(const [name,size]of [['a','320x180'],['b','640x1120']]){const file=path.join(dir,name+'.mp4');await ffmpeg(['-f','lavfi','-i',`testsrc2=s=${size}:r=30:d=0.4`,'-an','-c:v','libx264','-threads','2',file]);inputs['library/'+name+'.mp4']={path:file,info:await inspectMedia(file,ctx)};}
  for(const fit of ['cover','contain','background_blur']){const timeline=validateTimeline({schemaVersion:'1.0',projectId:'sar-regression',output:{width:1080,height:1920,fps:30,fit,videoBitrate:'1M'},timeline:['a','b'].map(id=>({id,source:{provider:'mega',path:'library/'+id+'.mp4'},start:0,end:.3})),render:{provider:'cpu',cpuPreset:'ultrafast'}});const output=path.join(dir,fit+'.mp4');await renderTimeline(timeline,inputs,output,ctx);const probe=JSON.parse((await runProcess('ffprobe',['-v','error','-show_streams','-of','json',output])).stdout);assert.equal(probe.streams[0].sample_aspect_ratio,'1:1');}
 }finally{if(oldRoot===undefined)delete process.env.CACHE_ROOT;else process.env.CACHE_ROOT=oldRoot;await fs.rm(dir,{recursive:true,force:true});}
});
test('CPU renders real mixed-FPS silent/sounding crossfade speed text and music timeline',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'stt-timeline-')),oldRoot=process.env.CACHE_ROOT;process.env.CACHE_ROOT=dir;
 try{
  const a=path.join(dir,'a.mp4'),b=path.join(dir,'b.mp4'),music=path.join(dir,'music.wav'),out=path.join(dir,'out.mp4');const ctx={workDir:path.join(dir,'work')};await fs.mkdir(ctx.workDir);
  await ffmpeg(['-f','lavfi','-i','testsrc2=s=320x180:r=25:d=2','-an','-c:v','libx264','-threads','2',a]);
  await ffmpeg(['-f','lavfi','-i','color=c=blue:s=180x320:r=30:d=2','-f','lavfi','-i','sine=frequency=440:duration=2','-c:v','libx264','-threads','2','-c:a','aac','-shortest',b]);
  await ffmpeg(['-f','lavfi','-i','sine=frequency=220:duration=1',music]);
  const t=validateTimeline({schemaVersion:'1.0',projectId:'real',output:{width:180,height:320,fps:30,fit:'background_blur',videoBitrate:'1M'},timeline:[{id:'a',source:{provider:'mega',path:'library/a.mp4'},start:0,end:1.5},{id:'b',source:{provider:'mega',path:'library/b.mp4'},start:0,end:2,speed:2,transition:{type:'crossfade',duration:.25}}],overlays:[{type:'text',text:"100% test: '; %{pts}",start:0,end:1}],audio:{normalize:true,music:{provider:'mega',path:'assets/music.wav'}},colorGrading:{preset:'warm_cinematic',intensity:.6},render:{provider:'cpu'}});
  const inputs={'library/a.mp4':{path:a,info:await inspectMedia(a,ctx)},'library/b.mp4':{path:b,info:await inspectMedia(b,ctx)},'assets/music.wav':{path:music,info:await inspectMedia(music,ctx)}};
  await assert.rejects(()=>renderTimeline(t,inputs,a,ctx),(e:any)=>e.code==='ORIGINAL_OVERWRITE');
  const result=await renderTimeline(t,inputs,out,ctx);assert.equal(result.provider,'cpu');
  const probe=await runProcess('ffprobe',['-v','error','-show_streams','-show_format','-of','json',out]);const info=JSON.parse(probe.stdout);assert.ok(Math.abs(Number(info.format.duration)-2.25)<.12);assert.equal(info.streams[0].width,180);assert.equal(info.streams[0].height,320);assert.ok(info.streams.some((s:any)=>s.codec_name==='aac'));
  const decoded=await ffmpeg(['-v','error','-i',out,'-f','null','-']);assert.equal(decoded.exitCode,0);
 }finally{if(oldRoot===undefined)delete process.env.CACHE_ROOT;else process.env.CACHE_ROOT=oldRoot;await fs.rm(dir,{recursive:true,force:true});}
});
