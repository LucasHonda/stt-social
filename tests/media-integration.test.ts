import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {ffmpeg} from '../src/process';
import {inspectMedia,extractFrames,detectScenes,invokeMediaTool,analyzeMediaQuality} from '../src/media';
test('real FFmpeg silent-video tools and audio transition',{skip:process.env.MEDIA_INTEGRATION!=='1',timeout:120000},async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'stt-media-real-'));const old=process.env.CACHE_ROOT;process.env.CACHE_ROOT=root;const ctx={workDir:path.join(root,'job')};
 try{
 const input=path.join(root,'input.mp4');await ffmpeg(['-f','lavfi','-i','testsrc2=s=160x240:r=30:d=2','-c:v','libx264','-pix_fmt','yuv420p',input]);
 const info=await inspectMedia(input,ctx);assert.equal(info.integrity,true);assert.equal(info.hasAudio,false);assert.equal(info.height,240);
 assert.equal((await extractFrames(input,{maxFrames:2,contactSheet:true},ctx)).frames.length,2);
 assert.equal((await detectScenes(input,{representativeFrames:false},ctx)).scenes.length,1);
 const result=await invokeMediaTool('apply_transition',[input,input],{duration:.5,offset:1.5},ctx) as {output:string};const merged=await inspectMedia(result.output,ctx);assert.equal(merged.hasAudio,true);assert.ok(Math.abs(merged.duration!-3.5)<.2);
 const text=await invokeMediaTool('add_text',[input],{text:'literal: % \\ ; [x]',end:1},ctx) as {output:string};assert.equal((await inspectMedia(text.output,ctx)).integrity,true);
 const quality=await analyzeMediaQuality(input,ctx);assert.equal(quality.corrupt,false);
 }finally{if(old===undefined)delete process.env.CACHE_ROOT;else process.env.CACHE_ROOT=old;await fs.rm(root,{recursive:true,force:true});}
});
