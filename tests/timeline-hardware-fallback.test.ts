import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {getProviders,IntelVAAPIProvider,compileIntelFastPath} from '../src/providers';
import {renderTimeline,validateTimeline} from '../src/timeline';
import {inspectMedia} from '../src/media';
import {ffmpeg} from '../src/process';
test('unavailable hardware fast path recovers through original CPU graph',async ctx=>{
 if((await getProviders()).find(p=>p.name==='intel_vaapi')?.available){ctx.skip('Requires absent GPU to exercise real device failure');return;}
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'stt-hw-fallback-')),oldRoot=process.env.CACHE_ROOT;process.env.CACHE_ROOT=dir;
 try{
  const workDir=path.join(dir,'work');await fs.mkdir(workDir);const file=path.join(dir,'source.mp4'),output=path.join(dir,'output.mp4');
  await ffmpeg(['-f','lavfi','-i','testsrc2=s=320x180:r=30:d=1','-an','-c:v','libx264','-threads','2',file]);
  const info=await inspectMedia(file,{workDir});
  const timeline=validateTimeline({schemaVersion:'1.0',projectId:'fallback',output:{width:256,height:144},timeline:[{id:'a',source:{provider:'mega',path:'library/a.mp4'},start:0,end:.75}],render:{provider:'intel_vaapi',fallback:true}});
  const inputs={'library/a.mp4':{path:file,info}};assert.ok(compileIntelFastPath(timeline,inputs));
  ctx.mock.method(IntelVAAPIProvider.prototype,'isAvailable',async()=>true);
  const result=await renderTimeline(timeline,inputs,output,{workDir});assert.equal(result.provider,'cpu');assert.equal(result.fallbackFrom,'intel_vaapi');assert.deepEqual(result.acceleration,[]);
  const rendered=await inspectMedia(output,{workDir});assert.equal(rendered.integrity,true);assert.equal(rendered.width,256);assert.equal(rendered.height,144);assert.ok(Math.abs((rendered.duration||0)-.75)<.1);
 }finally{if(oldRoot===undefined)delete process.env.CACHE_ROOT;else process.env.CACHE_ROOT=oldRoot;await fs.rm(dir,{recursive:true,force:true});}
});
