'use strict';
// Run inside the engine container: node /state/media-matrix.cjs
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const {createReadStream} = require('node:fs');
const sharp = require('/app/node_modules/sharp');
const {invokeMediaTool} = require('/app/dist/src/media');
const {ffmpeg,runProcess} = require('/app/dist/src/process');
const {storage} = require('/app/dist/src/storage');
const REPORT='/data/apps/stt-social/state/phase1-media-matrix.json';
const JOB='phase1-media-matrix';
const report={schemaVersion:'1.0',startedAt:new Date().toISOString(),syntheticOnly:true,remoteUploads:false,cases:[],fixtures:{},cleanup:{completed:false},limitations:['Synthetic fixtures do not establish real Insta360 proprietary-mode compatibility.','Quality assertions validate measured technical signals, not subjective quality.']};
let jobRoot,scratch,ctx;
const inputs=new Map();
async function sha(file){const h=crypto.createHash('sha256');for await(const b of createReadStream(file))h.update(b);return h.digest('hex');}
async function save(){report.passed=report.cases.filter(c=>c.status==='passed').length;report.failed=report.cases.filter(c=>c.status==='failed').length;report.updatedAt=new Date().toISOString();await fs.writeFile(REPORT,JSON.stringify(report,null,2));}
async function check(name,fn){const start=Date.now();try{const measurements=await fn();report.cases.push({name,status:'passed',seconds:(Date.now()-start)/1000,measurements:measurements??null});}catch(e){report.cases.push({name,status:'failed',seconds:(Date.now()-start)/1000,error:{code:e.code??null,message:String(e.message??e).slice(-6000)}});}await save();}
async function fixture(name,extension,produce){await check('fixture:'+name,async()=>{const file=path.join(scratch,name+'.'+extension);await produce(file);inputs.set(file,await sha(file));report.fixtures[name]={file,bytes:(await fs.stat(file)).size,sha256:inputs.get(file)};return report.fixtures[name];});}
function source(name){const f=report.fixtures[name]?.file;if(!f)throw new Error('Fixture unavailable: '+name);return f;}
async function tool(name,names,options={}){return invokeMediaTool(name,names.map(source),options,ctx);}
async function info(file){return invokeMediaTool('inspect_media',[file],{},ctx);}
async function video(file,expected={}){const m=await info(file);assert.equal(m.type,'video');assert.equal(m.integrity,true);assert.equal(m.compatible,true);assert.ok(m.duration>0);for(const [key,value]of Object.entries(expected)){if(key==='duration')assert.ok(Math.abs(m.duration-value)<.2,`duration ${m.duration} expected ${value}`);else assert.equal(m[key],value,key);}const p=JSON.parse((await runProcess('ffprobe',['-v','error','-show_format','-show_streams','-of','json',file])).stdout);assert.equal(p.format.tags?.location,undefined);return {width:m.width,height:m.height,duration:m.duration,codec:m.codec,fps:m.fps,hasAudio:m.hasAudio,rotation:m.rotation,bytes:(await fs.stat(file)).size};}
async function image(file,expected={}){const m=await sharp(file,{failOn:'warning'}).metadata();await sharp(file,{failOn:'warning'}).stats();assert.equal(m.format,'jpeg');assert.equal(m.space,'srgb');assert.equal(m.exif,undefined);assert.equal(m.xmp,undefined);assert.equal(m.orientation,undefined);for(const[k,v]of Object.entries(expected))assert.equal(m[k],v,k);return {width:m.width,height:m.height,format:m.format,space:m.space,bytes:(await fs.stat(file)).size};}
async function synth(file,{size='160x240',fps=30,duration=2,audio=true,codec='libx264',filter}={}){const args=['-f','lavfi','-i',`testsrc2=s=${size}:r=${fps}:d=${duration}`];if(audio)args.push('-f','lavfi','-i',`sine=frequency=440:sample_rate=48000:duration=${duration}`);if(filter)args.push('-vf',filter);args.push('-c:v',codec,'-threads','2');if(codec==='libx265')args.push('-x265-params','pools=1:frame-threads=1:log-level=error');else args.push('-preset','ultrafast');args.push('-pix_fmt','yuv420p');if(audio)args.push('-c:a','aac');args.push('-map_metadata','-1','-movflags','+faststart',file);await ffmpeg(args);}
async function rejected(name,names,options,pattern){await assert.rejects(()=>tool(name,names,options),pattern);return {rejected:true};}
async function listDerived(dir){const result=[];for(const entry of await fs.readdir(dir,{withFileTypes:true})){const file=path.resolve(dir,entry.name);assert.ok(file.startsWith(scratch+path.sep));assert.equal(entry.isSymbolicLink(),false,'No symlink traversal');if(entry.isDirectory())result.push(...await listDerived(file));else if(entry.isFile())result.push(path.relative(jobRoot,file).split(path.sep).join('/'));else throw new Error('Unexpected filesystem entry');}return result;}
async function main(){
 await fs.mkdir(path.dirname(REPORT),{recursive:true});
 const reservation=await storage({operation:'reserve',jobId:JOB,bytes:1024**3});jobRoot=path.resolve(reservation.directory);scratch=path.join(jobRoot,'scratch');ctx={workDir:path.join(scratch,'operations')};await fs.mkdir(ctx.workDir,{recursive:true});
 await fixture('vertical','mp4',f=>synth(f));
 await fixture('horizontal','mp4',f=>synth(f,{size:'240x160'}));
 await fixture('silent','mp4',f=>synth(f,{audio:false}));
 await fixture('fps24','mp4',f=>synth(f,{fps:24}));
 await fixture('hevc','mp4',f=>synth(f,{codec:'libx265',duration:1}));
 await fixture('4k','mp4',f=>synth(f,{size:'3840x2160',duration:1,audio:false,fps:10}));
 await fixture('rotation','mp4',f=>ffmpeg(['-display_rotation','90','-i',source('horizontal'),'-map','0','-c','copy',f]));
 await fixture('corrupt','mp4',async f=>{const b=await fs.readFile(source('vertical'));await fs.writeFile(f,b.subarray(0,Math.floor(b.length*.65)));});
 await fixture('invalid','mp4',f=>fs.writeFile(f,'synthetic invalid media, no personal data'));
 await fixture('scene','mp4',f=>ffmpeg(['-f','lavfi','-i','color=c=black:s=160x240:r=30:d=1','-f','lavfi','-i','color=c=white:s=160x240:r=30:d=1','-filter_complex','[0:v][1:v]concat=n=2:v=1:a=0[v]','-map','[v]','-c:v','libx264','-pix_fmt','yuv420p',f]));
 for(const [name,color]of [['dark','black'],['bright','white']])await fixture(name,'mp4',f=>ffmpeg(['-f','lavfi','-i',`color=c=${color}:s=160x240:r=30:d=1`,'-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t','1','-c:v','libx264','-c:a','aac','-pix_fmt','yuv420p',f]));
 await fixture('blurred','mp4',f=>synth(f,{filter:'boxblur=12:2',duration:1}));
 await fixture('clipped','mkv',f=>ffmpeg(['-f','lavfi','-i','testsrc2=s=160x240:r=30:d=1','-f','lavfi','-i','aevalsrc=sgn(sin(2*PI*440*t)):s=48000:d=1','-c:v','libx264','-pix_fmt','yuv420p','-c:a','pcm_s16le',f]));
 await fixture('music','wav',f=>ffmpeg(['-f','lavfi','-i','sine=frequency=880:sample_rate=48000:duration=2','-c:a','pcm_s16le',f]));
 await fixture('portrait-photo','jpg',f=>sharp({create:{width:80,height:120,channels:3,background:'#c76332'}}).jpeg().toFile(f));
 await fixture('rotated-photo','jpg',f=>sharp({create:{width:120,height:80,channels:3,background:'#327bc7'}}).withMetadata({orientation:6}).jpeg().toFile(f));
 await fixture('large-photo','jpg',f=>sharp({create:{width:1920,height:1080,channels:3,background:'#32c782'}}).jpeg().toFile(f));
 await fixture('duplicate','mp4',f=>fs.copyFile(source('vertical'),f));
 for(const [name,expected]of [['vertical',{width:160,height:240,codec:'h264',hasAudio:true}],['horizontal',{width:240,height:160}],['4k',{width:3840,height:2160}],['hevc',{codec:'hevc'}],['silent',{hasAudio:false}],['fps24',{fps:24}]])await check('inspect_media:'+name,()=>video(source(name),expected));
 await check('inspect_media:rotation',async()=>{const m=await tool('inspect_media',['rotation']);assert.equal(Math.abs(m.rotation),90);assert.equal(m.integrity,true);return m;});
 await check('inspect_media:invalid_rejected',()=>rejected('inspect_media',['invalid'],{},/./));
 await check('inspect_media:corrupt_rejected_or_flagged',async()=>{try{const m=await tool('inspect_media',['corrupt']);assert.equal(m.integrity,false);return {integrity:m.integrity};}catch(e){if(e.code==='ERR_ASSERTION')throw e;return {rejected:true,code:e.code??null,message:e.message};}});
 await check('inspect_image:orientation',async()=>{const m=await tool('inspect_image',['rotated-photo']);assert.equal(m.width,80);assert.equal(m.height,120);assert.equal(m.rotation,90);assert.equal(m.integrity,true);return m;});
 await check('extract_frames:timestamps_and_contact_sheet',async()=>{const r=await tool('extract_frames',['vertical'],{timestamps:[.1,.8,1.5],maxFrames:3,width:160,contactSheet:true});assert.equal(r.frames.length,3);for(const f of r.frames)await image(f.file,{width:160});const sheet=await image(r.contactSheet,{width:480,height:90});return {timestamps:r.frames.map(f=>f.timestamp),sheet};});
 await check('extract_frames:interval_bounded',async()=>{const r=await tool('extract_frames',['vertical'],{interval:.1,maxFrames:5,width:80});assert.equal(r.frames.length,5);for(const f of r.frames)await image(f.file);return {count:r.frames.length};});
 await check('extract_frames:even_sampling',async()=>{const r=await tool('extract_frames',['vertical'],{maxFrames:2,width:80});assert.equal(r.frames.length,2);assert.ok(r.frames[0].timestamp>0&&r.frames[1].timestamp<2.1);return {timestamps:r.frames.map(f=>f.timestamp)};});
 await check('extract_frames:reject_over_100',()=>rejected('extract_frames',['vertical'],{maxFrames:101},/./));
 await check('extract_frames:reject_timestamp_after_eof',()=>rejected('extract_frames',['vertical'],{timestamps:[999]},/./));
 await check('detect_scenes:representative_frames',async()=>{const r=await tool('detect_scenes',['scene'],{threshold:.1,representativeFrames:true,maxScenes:10});assert.ok(r.scenes.length>=2);assert.equal(r.scenes[0].start,0);assert.ok(Math.abs(r.scenes.at(-1).end-2)<.1);assert.equal(r.frames.frames.length,r.scenes.length);for(const s of r.scenes){assert.ok(s.duration>0);assert.ok(s.representativeTimestamp>s.start&&s.representativeTimestamp<s.end);}for(const f of r.frames.frames)await image(f.file);return {scenes:r.scenes};});
 const operations=[
 ['trim_video',['vertical'],{start:.25,end:1.25},{duration:1,hasAudio:true}],
 ['merge_clips',['vertical','silent'],{},{duration:4,hasAudio:true}],
 ['crop_video',['vertical'],{width:120,height:160,x:20,y:40},{width:120,height:160}],
 ...['contain','cover','crop','background_blur'].map(fit=>['resize_video',['horizontal'],{width:160,height:240,fit},{width:160,height:240}]),
 ...[90,180,270].map(angle=>['rotate_video',['vertical'],{angle},angle===180?{width:160,height:240}:{width:240,height:160}]),
 ['change_speed',['vertical'],{speed:2},{duration:1,hasAudio:true}],
 ['change_speed',['vertical'],{speed:.5},{duration:4,hasAudio:true}],
 ['apply_transition',['vertical','silent'],{duration:.5,offset:1.5,type:'fade'},{duration:3.5,hasAudio:true}],
 ...['warm_cinematic','travel_cinematic','travel_dynamic','documentary','minimal'].map(preset=>['color_grade',['vertical'],{preset,intensity:.6},{}]),
 ['add_text',['vertical'],{text:'Teste literal: 100% ; [x] \\ Roma',start:0,end:1,fontSize:18,position:'bottom-center'},{}],
 ['add_music',['vertical','music'],{volume:.25,ambientVolume:.8},{hasAudio:true,duration:2}],
 ['mix_audio',['vertical','music'],{volume:.5,ambientVolume:.5},{hasAudio:true,duration:2}],
 ['normalize_audio',['vertical'],{integrated:-16},{hasAudio:true,duration:2}]
 ];
 for(let i=0;i<operations.length;i++){const[name,names,options,expected]=operations[i];await check(name+':'+i,async()=>{const r=await tool(name,names,options);const measured=await video(r.output,{codec:'h264',...expected});return {options,...measured};});}
 await check('merge_clips:reject_different_fps',()=>rejected('merge_clips',['vertical','fps24'],{},/geometry|FPS/));
 await check('apply_transition:reject_bad_offset',()=>rejected('apply_transition',['vertical','silent'],{duration:.5,offset:.1},/offset/));
 await check('add_music:reject_missing_ambient',()=>rejected('add_music',['silent','music'],{},/audio stream/));
 await check('rotate_video:reject_filter_injection',()=>rejected('rotate_video',['vertical'],{angle:'90;movie=/etc/passwd'},/./));
 await check('generate_thumbnail:video',async()=>{const r=await tool('generate_thumbnail',['vertical'],{timestamp:.5,width:160});assert.equal(r.frames.length,1);return image(r.frames[0].file,{width:160});});
 const imageOps=[['resize_image',['portrait-photo'],{width:100,height:100,fit:'contain'},{width:100,height:100}],['crop_image',['portrait-photo'],{left:10,top:20,width:40,height:60},{width:40,height:60}],['normalize_orientation',['rotated-photo'],{},{width:80,height:120}],['adjust_image',['portrait-photo'],{brightness:1.1,saturation:.9,contrast:1.05,quality:85},{width:80,height:120}],['generate_thumbnail',['large-photo'],{width:100,height:100,fit:'cover'},{width:100,height:100}]];
 for(const[name,names,options,expected]of imageOps)await check(name+':image',async()=>{const r=await tool(name,names,options);return image(r.output,expected);});
 for(const height of [1350,1080])await check('create_carousel:'+height,async()=>{const r=await tool('create_carousel',['portrait-photo','rotated-photo','large-photo'],{height,fit:'contain',quality:88});assert.equal(r.files.length,3);const manifest=JSON.parse(await fs.readFile(r.manifest,'utf8'));assert.deepEqual(manifest.files,r.files);const measured=[];for(let i=0;i<r.files.length;i++){assert.equal(r.files[i].order,i+1);measured.push(await image(r.files[i].file,{width:1080,height}));}return {images:measured};});
 await check('quality:dark_black_and_silence',async()=>{const r=await tool('analyze_media_quality',['dark']);assert.equal(r.corrupt,false);assert.ok(r.signals.darkFrames>0);assert.ok(r.signals.blackSegments.length>0);assert.ok(r.signals.silenceEvents.length>0);return r.signals;});
 await check('quality:overbright',async()=>{const r=await tool('analyze_media_quality',['bright']);assert.ok(r.signals.brightFrames>0);return r.signals;});
 await check('quality:blur_measured',async()=>{const r=await tool('analyze_media_quality',['blurred']);assert.notEqual(r.signals.blur,null);assert.ok(Number.isFinite(Number(r.signals.blur)));return r.signals;});
 await check('quality:clipping',async()=>{const r=await tool('analyze_media_quality',['clipped']);assert.notEqual(r.signals.audioPeakDb,null);assert.equal(r.signals.possibleClipping,true);return r.signals;});
 await check('quality:exact_duplicate',async()=>{const a=await tool('analyze_media_quality',['vertical']),b=await tool('analyze_media_quality',['duplicate']);assert.equal(a.sha256,b.sha256);assert.ok(a.limitations.length);return {sha256:a.sha256,method:'byte-exact duplicate only'};});
 await check('quality:image_signals',async()=>{const r=await tool('analyze_media_quality',['portrait-photo']);assert.ok(Number.isFinite(r.signals.meanLuma));assert.ok(Number.isFinite(r.signals.edgeVariance));return r.signals;});
 await check('originals_sha256_unchanged',async()=>{for(const[file,hash]of inputs)assert.equal(await sha(file),hash,path.basename(file));return {verifiedFiles:inputs.size};});
 if(!report.cases.some(c=>c.status==='failed'))await check('safe_cleanup_and_release',async()=>{const files=await listDerived(scratch);const result=await storage({operation:'discard-derived',jobId:JOB,files});assert.equal(result.removed.length,files.length);await storage({operation:'release',jobId:JOB});report.cleanup={completed:true,removedFiles:files.length};return report.cleanup;});
 else report.cleanup={completed:false,retainedForDiagnosis:true,jobId:JOB,directory:jobRoot};
 report.completedAt=new Date().toISOString();await save();console.log(JSON.stringify({report:REPORT,passed:report.passed,failed:report.failed,cleanup:report.cleanup}));if(report.failed)process.exitCode=1;
}
main().catch(async e=>{report.cases.push({name:'matrix_fatal',status:'failed',error:{message:String(e.stack??e)}});report.cleanup={completed:false,retainedForDiagnosis:true,directory:jobRoot??null};try{await save();}catch{}console.error(e);process.exitCode=1;});
