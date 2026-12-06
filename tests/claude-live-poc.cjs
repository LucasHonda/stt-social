/* Real, opt-in personal subscription POC. No publication, no paid API transport. */
const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process'),{randomUUID}=require('node:crypto');
const sharp=require('sharp'),{z}=require('zod');
const {db}=require('../dist/src/db'),native=require('../dist/src/claude-code-provider');
const ai=require('../dist/src/editorial-ai'),{EditorialService}=require('../dist/src/editorial-service');
const {storage,storageBase}=require('../dist/src/storage');
const {editorialPlanSchema,compileEditorialTimeline}=require('../dist/src/editorial-contracts');
const {EngineService}=require('../dist/src/service'),{queue}=require('../dist/src/queue');
const {publicationQueue}=require('../dist/src/publication-queue');
const reportFile=path.join(storageBase,'state','claude-poc.json');
const report={startedAt:new Date().toISOString(),syntheticOnly:true,publicationAttempted:false,paidApiEnabled:false,checks:{}};
const save=()=>fs.writeFile(reportFile,JSON.stringify(report,null,2));
const pause=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 let lease=false;
 try{
  let status=await native.getClaudeStatus();assert.equal(status.auth.authMethod,'claude.ai');assert.equal(status.auth.subscriptionType,'pro');assert.equal(status.isolationReady,true);
  report.auth=status.auth;report.checks.officialProAuthentication=true;
  // Operator answered "feito" to the official login + disabled extra usage instruction.
  await native.setClaudeConfig({enabled:true,subscriptionOnlyConfirmed:true,extraUsageDisabledConfirmed:true,timeoutSeconds:300,maxAttempts:1});
  // Global provider stays unconfigured while independent manual acceptance tests run.
  const service=new EditorialService();let project=(await service.projects()).find(p=>p.id==='claude-poc');
  if(!project)project=await service.createProject({id:'claude-poc',name:'Claude — prova sintética',folders:['library/phase1-synthetic-fixtures'],travel:{enabled:false}});
  const colors=['red','green','blue','yellow','purple'];const images=[];
  for(let i=0;i<5;i++){const svg=`<svg width="640" height="480"><rect width="640" height="480" fill="white"/><circle cx="320" cy="240" r="130" fill="${colors[i]}"/><text x="30" y="45" font-size="30">SYNTHETIC ${i+1}</text></svg>`;images.push({mime:'image/jpeg',data:(await sharp(Buffer.from(svg)).jpeg().toBuffer()).toString('base64')});}
  const analysisSchema={type:'object',additionalProperties:false,required:['images','caption'],properties:{images:{type:'array',minItems:5,maxItems:5,items:{type:'object',additionalProperties:false,required:['index','color','shape'],properties:{index:{type:'integer'},color:{type:'string'},shape:{type:'string'}}}},caption:{type:'string'}}};
  const request={task:'mediaAnalysis',projectId:'claude-poc',prompt:'Read ALL five local images. Return each index 1..5, central shape and its English color. Caption in Portuguese explicitly stating these are synthetic test images, no real travel claim.',images,schema:analysisSchema,sourceHash:'five-synthetic-circles-v1'};
  const analyzed=await native.claudeGenerate(request);report.images=analyzed;assert.equal(analyzed.data.images.length,5);
  for(let i=0;i<5;i++){const item=analyzed.data.images.find(x=>x.index===i+1);assert.ok(item);assert.ok(item.color.toLowerCase().includes(colors[i]));assert.match(item.shape,/circle/i);}
  report.checks.fiveLocalImages=true;const again=await native.claudeGenerate(request);assert.equal(again.cached,true);report.checks.cachedWithoutNewExecution=true;await save();
  const reserve=await storage({operation:'reserve',jobId:'claude-poc',bytes:192*1024*1024});lease=true;const scratch=path.join(reserve.directory,'scratch');await fs.mkdir(scratch,{recursive:true});
  const media=[],frames=[];
  for(let i=1;i<=3;i++){
   const remote=`library/phase1-synthetic-fixtures/video-${i}.mp4`;const downloaded=await storage({operation:'download',jobId:'claude-poc',remote,local:`inputs/video-${i}.mp4`});
   const id=`00000000-0000-4000-8000-${String(i).padStart(12,'0')}`;media.push({id,remote_path:remote,sha256:downloaded.sha256,type:'VIDEO',metadata:{duration:8}});
   for(const t of [1,5]){const file=path.join(scratch,`v${i}-${t}.jpg`);execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-threads','1','-ss',String(t),'-i',downloaded.path,'-frames:v','1','-vf','scale=640:-2','-y',file],{timeout:30000});frames.push({mime:'image/jpeg',data:(await fs.readFile(file)).toString('base64')});}
  }
  const plan=await native.claudeGenerate({task:'editorialReasoning',projectId:'claude-poc',prompt:'Create a truthful synthetic demonstration Reel. Images are 2 actual frames per video in this order: '+JSON.stringify(media)+'. Select all 3 video IDs, exact start=0/end=7 for each, roles opening/development/ending. preset minimal, musicAssetId null, duration about21 seconds. Explain the visible synthetic patterns; no invented travel. Caption in Portuguese clearly synthetic demonstration. privacy.requiresReview=true. Return the requested editorial schema.',images:frames,schema:z.toJSONSchema(editorialPlanSchema,{target:'draft-7'}),sourceHash:'fixture-three-videos-v1'});
  const parsed=editorialPlanSchema.parse(plan.data);const timeline=compileEditorialTimeline('claude-poc',parsed,media);report.plan=plan;report.timeline=timeline;report.checks.framesAnalyzed=true;report.checks.schemaValidatedTimeline=true;assert.ok(parsed.caption.length>5);report.checks.captionGenerated=true;await save();
  const engine=new EngineService();let submitted=await engine.submit({type:'reel',timeline,outputPrefix:'rendered/reels/claude-pro-poc'},'claude-pro-poc-v1','claude-poc');
  if(submitted.status==='FAILED'){report.previousRenderFailure=submitted.error;submitted=await engine.retry(submitted.id);}
  report.renderJobId=submitted.id;await save();
  const until=Date.now()+900000;let rendered;
  while(Date.now()<until){rendered=await engine.get(submitted.id);if(['COMPLETED','FAILED','CANCELLED'].includes(rendered.status))break;await pause(3000);}
  assert.equal(rendered.status,'COMPLETED');report.render=rendered;report.checks.reelRenderedOnNas=true;report.finishedAt=new Date().toISOString();report.billing={transport:'official Claude Code personal Pro login',apiKeyConfigured:false,paidFallback:false,extraUsageDisabled:'OPERATOR_CONFIRMED',invoiceVerified:false,cliCostIsNotInvoice:true};await save();console.log(JSON.stringify({reportFile,checks:report.checks,renderJobId:report.renderJobId}));
 }catch(e){report.error={code:e.code??null,message:e.message};await save();console.error(JSON.stringify(report.error));process.exitCode=1;}
 finally{if(lease){try{report.cleanup=await storage({operation:'cleanup-retained',jobId:'claude-poc'});await save();}catch(e){console.error('POC cleanup requires review');}}await queue.close();await publicationQueue.close();await db.end();}
})();
