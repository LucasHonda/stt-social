/* Third real subscription call: review sampled frames from the actual rendered Reel. */
const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict'),{execFileSync}=require('node:child_process'),{createReadStream}=require('node:fs'),{createHash}=require('node:crypto');
const {db}=require('../dist/src/db'),{storage,storageBase}=require('../dist/src/storage'),{claudeGenerate}=require('../dist/src/claude-code-provider');
const file=path.join(storageBase,'state','claude-poc.json');let reserved=false;
(async()=>{try{
 const report=JSON.parse(await fs.readFile(file,'utf8'));assert.ok(report.checks.reelRenderedOnNas);
 const output=report.render.result.outputs.find(o=>o.remote.endsWith('.mp4'));assert.ok(output?.sha256);
 const reserve=await storage({operation:'reserve',jobId:'claude-poc-review',bytes:192*1024*1024});reserved=true;
 const downloaded=await storage({operation:'download',jobId:'claude-poc-review',remote:output.remote,local:'inputs/reel.mp4'});const hash=createHash('sha256');for await(const chunk of createReadStream(downloaded.path))hash.update(chunk);assert.equal(hash.digest('hex'),output.sha256);
 const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_format','-show_streams','-of','json',downloaded.path],{encoding:'utf8',timeout:30000}));
 const video=probe.streams.find(s=>s.codec_type==='video');assert.equal(video.width,1080);assert.equal(video.height,1920);assert.equal(video.codec_name,'h264');assert.ok(Number(probe.format.duration)>=15);
 const scratch=path.join(reserve.directory,'scratch');await fs.mkdir(scratch,{recursive:true});const images=[];
 for(const t of [2,10,18]){const frame=path.join(scratch,t+'.jpg');execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-threads','1','-ss',String(t),'-i',downloaded.path,'-frames:v','1','-vf','scale=480:-2','-y',frame],{timeout:30000});images.push({mime:'image/jpeg',data:(await fs.readFile(frame)).toString('base64')});}
 const schema={type:'object',additionalProperties:false,required:['passed','synthetic','frameDescriptions','captionReview','requiresHumanReview','warnings'],properties:{passed:{type:'boolean'},synthetic:{type:'boolean'},frameDescriptions:{type:'array',minItems:3,maxItems:3,items:{type:'string'}},captionReview:{type:'string'},requiresHumanReview:{type:'boolean'},warnings:{type:'array',items:{type:'string'}}}};
 const review=await claudeGenerate({task:'quality',projectId:'claude-poc',prompt:'Review these THREE actual sampled frames from a rendered synthetic test Reel at2,10,18 seconds. Assess visible framing/test patterns only; this is not full motion/audio review. Caption: '+report.plan.data.caption+'. Report truthful limitations, synthetic true, requiresHumanReview true. Do not invent real travel, claim publication or approve publication.',schema,images,sourceHash:output.sha256});
 assert.equal(review.data.synthetic,true);assert.equal(review.data.requiresHumanReview,true);report.videoReview=review;report.videoProbe={duration:Number(probe.format.duration),width:video.width,height:video.height,codec:video.codec_name};report.checks.renderedVideoAnalyzed=true;await fs.writeFile(file,JSON.stringify(report,null,2));console.log(JSON.stringify({renderedVideoAnalyzed:true,result:review.data}));
 }catch(e){console.error(JSON.stringify({code:e.code,message:e.message}));process.exitCode=1;}finally{if(reserved){const r=await storage({operation:'cleanup-retained',jobId:'claude-poc-review'});assert.equal(r.released,true);}await db.end();}
})();
