import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import {createHash} from 'node:crypto';import sharp from 'sharp';
import {livePhotoMetadata,prepareImageInput,readLivePhoto} from '../src/iphone-media';import {inspectMedia,analyzeMediaQuality} from '../src/media';import {imageOperation} from '../src/image';import {ffmpeg,runProcess} from '../src/process';
test('Live Photo association needs an Apple content identifier, not matching filenames',()=>{
 const id='AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE';
 assert.deepEqual(livePhotoMetadata({ContentIdentifier:id},'photo.HEIC'),{contentIdentifier:id.toLowerCase(),role:'STILL',source:'APPLE_CONTENT_IDENTIFIER'});
 assert.equal(livePhotoMetadata({FileName:'photo.MOV'},'photo.MOV'),null);
 assert.equal(livePhotoMetadata({ContentIdentifier:'invalid'},'photo.heic'),null);
 assert.equal(livePhotoMetadata({ContentIdentifier:id},'photo.mov')?.role,'MOTION');
});
test('real iPhone HEIC supports inspection, thumbnail, quality and photo render without changing its bytes',{skip:!process.env.HEIC_FIXTURE},async()=>{
 const source=process.env.HEIC_FIXTURE!,root=await fs.mkdtemp(path.join(path.dirname(source),'heic-test-')),ctx={workDir:root};
 const original=await fs.readFile(source),before=createHash('sha256').update(original).digest('hex');
 try{const info=await inspectMedia(source,ctx);assert.equal(info.type,'image');assert.equal(info.integrity,true);assert.equal(info.compatible,true);assert.ok(info.width!>1000&&info.height!>1000);
 const live=await readLivePhoto(source,ctx);assert.equal(live?.role,'STILL');assert.ok(live?.contentIdentifier);
 const motion=path.join(root,'synthetic.mov');await ffmpeg(['-f','lavfi','-i','color=c=blue:s=160x120:d=1','-c:v','libx264','-an',motion],{});
 await runProcess('exiftool',['-overwrite_original','-Keys:ContentIdentifier='+live!.contentIdentifier,motion]);
 const motionInfo=await inspectMedia(motion,ctx);assert.equal(motionInfo.compatible,true);assert.equal(motionInfo.type,'video');
 const motionLive=await readLivePhoto(motion,ctx);assert.equal(motionLive?.role,'MOTION');assert.equal(motionLive?.contentIdentifier,live!.contentIdentifier);
 const normalized=await prepareImageInput(source,ctx);assert.equal(normalized,await prepareImageInput(source,ctx));
 const quality=await analyzeMediaQuality(source,ctx);assert.equal(quality.corrupt,false);
 const result=await imageOperation('create_carousel',[source],{fit:'cover'},{workDir:root})as {files:{file:string}[]};const meta=await sharp(result.files[0].file).metadata();assert.equal(meta.width,1080);assert.equal(meta.height,1350);assert.equal(meta.exif,undefined);
 assert.equal(createHash('sha256').update(await fs.readFile(source)).digest('hex'),before);
 }finally{await fs.rm(root,{recursive:true,force:true});}
});
