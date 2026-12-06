import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import {imageOperation} from '../src/image';
import {invokeMediaTool} from '../src/media';

test('image carousel preserves originals, normalizes orientation and strips EXIF',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'stt-media-'));const previous=process.env.CACHE_ROOT;process.env.CACHE_ROOT=root;
 try{const source=path.join(root,'source.jpg');await sharp({create:{width:80,height:40,channels:3,background:'#ffaa00'}}).withMetadata({orientation:6}).jpeg().toFile(source);const original=await fs.readFile(source);const result=await imageOperation('create_carousel',[source],{}, {workDir:path.join(root,'job')}) as {files:{file:string}[]};const meta=await sharp(result.files[0].file).metadata();assert.equal(meta.width,1080);assert.equal(meta.height,1350);assert.equal(meta.exif,undefined);assert.deepEqual(await fs.readFile(source),original);
 await assert.rejects(invokeMediaTool('inspect_media',[path.resolve(root,'..','outside.mp4')],{}, {workDir:path.join(root,'job')}),/outside authorized/);
 }finally{if(previous===undefined)delete process.env.CACHE_ROOT;else process.env.CACHE_ROOT=previous;await fs.rm(root,{recursive:true,force:true});}
});

test('editorial photos fill the frame without white padding',async()=>{
 const {editorialImageOptions}=await import('../src/image');
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'stt-media-'));const previous=process.env.CACHE_ROOT;process.env.CACHE_ROOT=root;
 try{const source=path.join(root,'portrait.jpg');await sharp({create:{width:90,height:160,channels:3,background:'#884422'}}).jpeg().toFile(source);
 const result=await imageOperation('create_carousel',[source],editorialImageOptions,{workDir:path.join(root,'job')})as {files:{file:string}[]};
 const {data,info}=await sharp(result.files[0].file).raw().toBuffer({resolveWithObject:true});assert.equal(info.width,1080);assert.equal(info.height,1350);
 for(const x of [0,info.width-1]){const i:number=(Math.floor(info.height/2)*info.width+x)*info.channels;assert.ok(data[i]<200&&data[i+1]<150&&data[i+2]<150,'side pixel must contain photograph, never white padding');}
 }finally{if(previous===undefined)delete process.env.CACHE_ROOT;else process.env.CACHE_ROOT=previous;await fs.rm(root,{recursive:true,force:true});}
});
