import {Body,Controller,Delete,Get,Param,Patch,Post,Put,Query,Req,Res} from '@nestjs/common';
import {ApiBearerAuth} from '@nestjs/swagger';
import {createHash,randomUUID} from 'node:crypto';
import {z} from 'zod';
import {EngineError} from './contracts';
import {db} from './db';
import {EditorialService,uuid} from './editorial-service';
import {editorialEvent} from './editorial-db';
import {catalogProgress,discoverMedia,listMedia,getMedia,updateMedia,findSimilarMedia} from './editorial-catalog';
import {getAISettings,setAISettings,getAIUsage,testAIConnection} from './editorial-ai';
import {enqueueCatalog,enqueueEditorialRun,editorialQueue,createDiscovery} from './editorial-queue';
import {getClaudeStatus,requestClaudeAuthStatus,setClaudeConfig,resumeClaudeQueue,getClaudeHistory} from './claude-code-provider';
import {generateRunCaption,submitRunRender,prepareRunPublication,executeEditorialTool} from './editorial-harness';
import {createAuthorization,activateAutonomous} from './editorial-policy';
import {editorialTools} from './editorial-contracts';
import {receiveUpload} from './editorial-ingestion';
import {acquirePreview,servePrivateFile} from './editorial-previews';
import {EngineService} from './service';
import {PublicationService} from './publication-service';
import {storage} from './storage';
import {safeRelative} from './paths';
export const editorialService=new EditorialService();
const engine=new EngineService(),publishing=new PublicationService();
function projectId(value?:string){if(value===undefined||value==='')return undefined;if(typeof value!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(value))throw new EngineError('INVALID_REQUEST','Invalid project identifier');return value;}
export function editorialPage(value:unknown,fallback:number,max:number){if(value===undefined)return fallback;if(typeof value!=='string'||!/^\d+$/.test(value))throw new EngineError('INVALID_REQUEST','Invalid pagination');const n=Number(value);if(!Number.isSafeInteger(n)||n<0||n>max)throw new EngineError('INVALID_REQUEST','Invalid pagination');return n;}
function bool(value:unknown){if(value===undefined)return undefined;if(value==='true')return true;if(value==='false')return false;throw new EngineError('INVALID_REQUEST','Expected true or false');}
function object(raw:unknown){if(!raw||typeof raw!=='object'||Array.isArray(raw)||Buffer.byteLength(JSON.stringify(raw))>128*1024)throw new EngineError('INVALID_REQUEST','Expected bounded JSON object');return raw as Record<string,any>;}
async function mediaRequired(id:string){const media=await getMedia(id);if(!media)throw new EngineError('JOB_NOT_FOUND','Media not found');return media;}
function safeRun(row:any){if(!row)return row;const {request,...rest}=row;return {...rest,request:request?{...request}:request};}
export function thumbnailAsset(media:any){const a=media?.assets;if(a?.thumbnailMime!=='image/jpeg'||typeof a.thumbnailBase64!=='string'||a.thumbnailBase64.length>64000||!/^[A-Za-z0-9+/]+={0,2}$/.test(a.thumbnailBase64))throw new EngineError('PREVIEW_NOT_AVAILABLE','Catalog thumbnail not available');const bytes=Buffer.from(a.thumbnailBase64,'base64');if(bytes.length>48000||bytes.length<4||bytes[0]!==0xff||bytes[1]!==0xd8||createHash('sha256').update(bytes).digest('hex')!==a.thumbnailSha256)throw new EngineError('PREVIEW_INTEGRITY','Thumbnail integrity failed');return bytes;}
export function selectRunArtifact(outputs:unknown,kind:string,index:number){if(!['video','thumbnail','carousel'].includes(kind))throw new EngineError('INVALID_REQUEST','Invalid preview kind');const list=Array.isArray(outputs)?outputs:[];const eligible=list.filter((o:any)=>typeof o?.remote==='string'&&o.remote.startsWith('rendered/')&&(kind==='video'?/\.mp4$/i.test(o.remote):kind==='thumbnail'?(o.name==='thumbnail.jpg'||o.name==='thumbnail.png'):/\.(jpe?g|png)$/i.test(o.remote)&&!/^thumbnail\./i.test(o.name??'')));const artifact=eligible[index];if(!artifact)throw new EngineError('PREVIEW_NOT_AVAILABLE','Requested rendered preview is unavailable');safeRelative(artifact.remote);if(artifact.sha256&&!/^[a-f0-9]{64}$/i.test(artifact.sha256))throw new EngineError('PREVIEW_INTEGRITY','Invalid artifact digest');return artifact;}
async function importAndQueue(raw:unknown,scan=false){const b=z.object({projectId:z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),paths:z.array(z.string().min(1).max(1000)).min(1).max(500).optional()}).strict().parse(object(raw));if(!scan&&!b.paths)throw new EngineError('INVALID_REQUEST','Explicit import paths required');const result=await discoverMedia(b.projectId,b.paths,{manual:true});for(const id of result.readyIds)await enqueueCatalog(id);if(result.waiting)await createDiscovery(b.projectId,b.paths,true);return {...result,queued:result.readyIds.length,stabilityCheckQueued:result.waiting>0};}
const audioSchema=z.object({name:z.string().min(1).max(200),remote_path:z.string().min(1).max(1000),duration:z.number().finite().positive().max(86400).nullable().optional(),origin:z.string().max(2000).default(''),license:z.string().max(4000).default(''),restrictions:z.record(z.string(),z.unknown()).default({}),authorized:z.boolean().default(false),tags:z.array(z.string().max(100)).max(50).default([]),confirmAuthorized:z.boolean().optional()}).strict();
function audioInput(raw:unknown,old?:any){const b=audioSchema.parse({...old,...object(raw)});safeRelative(b.remote_path);if(!b.remote_path.startsWith('assets/music/')||!/\.(mp3|m4a|aac|wav|ogg|flac)$/i.test(b.remote_path))throw new EngineError('INVALID_AUDIO','Audio must use an assets/music/ file');if(b.authorized&&(!b.origin.trim()||!b.license.trim()||b.confirmAuthorized!==true))throw new EngineError('CONFIRMATION_REQUIRED','Confirm the audio license and origin explicitly');return b;}
@ApiBearerAuth()
@Controller('editorial')
export class EditorialController{
 @Get('claude/status')claudeStatus(){return getClaudeStatus();}
 @Get('claude/history')claudeHistory(@Query('projectId')p?:string){return getClaudeHistory(projectId(p));}
 @Post('claude/connection')claudeConnection(){return requestClaudeAuthStatus();}
 @Put('claude/settings')claudeSettings(@Body()body:unknown){return setClaudeConfig(object(body));}
 @Post('claude/resume')claudeResume(@Body()body:unknown){return resumeClaudeQueue(object(body));}
 @Get('overview')async overview(@Query('projectId')rawProject?:string){const p=projectId(rawProject);const [projects,media,runs,approvals,calendar,activity,notifications,costs,counts,health,worker]=await Promise.all([editorialService.projects(),listMedia({projectId:p,limit:12}),editorialService.runs(p,12),db.query("SELECT id,project_id,goal,type,status,publication_id,created_at FROM editorial_runs WHERE status IN('REQUIRES_REVIEW','AWAITING_APPROVAL')AND($1::text IS NULL OR project_id=$1)ORDER BY updated_at DESC LIMIT 100",[p??null]),editorialService.calendar(p),editorialService.activity(p),editorialService.notifications(),getAIUsage(p),db.query(`SELECT (SELECT count(*)::int FROM editorial_media WHERE deleted_at IS NULL AND($1::text IS NULL OR project_id=$1)) media,(SELECT count(*)::int FROM editorial_runs WHERE status IN('QUEUED','PLANNING','PLANNED','SUBMITTING_RENDER','RENDERING','REVIEWING')AND($1::text IS NULL OR project_id=$1)) runs,(SELECT count(*)::int FROM publication_plans WHERE status='PUBLISHED'AND($1::text IS NULL OR plan->>'projectId'=$1)) published,(SELECT count(*)::int FROM publication_plans WHERE status='SCHEDULED'AND($1::text IS NULL OR plan->>'projectId'=$1)) scheduled`,[p??null]),this.health(),db.query("SELECT updated_at FROM media_runtime WHERE name='editorial-worker'")]);return {projects,counts:counts.rows[0],recentMedia:media.items,runs:runs.map(safeRun),approvals:approvals.rows,calendar,activity:activity.slice(0,20),health:{...health,editorialWorker:{alive:!!worker.rows[0]&&Date.now()-new Date(worker.rows[0].updated_at).getTime()<30000,lastHeartbeat:worker.rows[0]?.updated_at??null}},costs:{...costs,totalUsd:costs.estimatedUsd,costKind:'ESTIMATED'},notifications:notifications.filter((n:any)=>!p||!n.project_id||n.project_id===p)};}
 private async health(){const [media,publication]=await Promise.all([engine.health(),publishing.health()]);return {...media,...publication};}
 @Get('projects')projects(){return editorialService.projects();}
 @Post('projects')createProject(@Body()body:unknown){return editorialService.createProject(object(body));}
 @Get('projects/:id')project(@Param('id')id:string){return editorialService.project(projectId(id)!);}
 @Patch('projects/:id')updateProject(@Param('id')id:string,@Body()body:unknown){return editorialService.updateProject(projectId(id)!,object(body));}
 @Delete('projects/:id')archiveProject(@Param('id')id:string){return editorialService.updateProject(projectId(id)!,{status:'ARCHIVED',travel:{enabled:false}});}
 @Get('catalog/progress')progress(@Query('projectId')id?:string){return catalogProgress(projectId(id));}
 @Get('media')media(@Query()query:Record<string,string>){const {projectId:p,search,q,type,status,favorite,unused,limit,offset,tag,groupLivePhotos,readyOnly,...unknown}=query;if(Object.keys(unknown).length)throw new EngineError('INVALID_REQUEST','Unknown media filter');const count=editorialPage(limit,48,200);if(count<1)throw new EngineError('INVALID_REQUEST','Positive limit required');return listMedia({readyOnly:bool(readyOnly),groupLivePhotos:bool(groupLivePhotos),projectId:projectId(p),q:search??q,type:type==='PHOTO'?'IMAGE':type,status,favorite:bool(favorite),unused:bool(unused),limit:count,offset:editorialPage(offset,0,100000),tag});}
 @Post('media/import')importMedia(@Body()body:unknown){return importAndQueue(body);}
 @Post('scan')scan(@Body()body:unknown){return importAndQueue(body,true);}
 @Get('media/:id')mediaItem(@Param('id')id:string){return mediaRequired(id);}
 @Patch('media/:id')updateMedia(@Param('id')id:string,@Body()body:unknown){return updateMedia(id,object(body));}
 @Delete('media/:id')deleteMedia(@Param('id')id:string){return updateMedia(id,{deleted:true});}
 @Get('media/:id/similar')similar(@Param('id')id:string){return findSimilarMedia(id);}
 @Post('media/:id/analyze')async analyze(@Param('id')id:string,@Body()body:unknown){z.object({force:z.boolean().optional()}).strict().parse(object(body));await mediaRequired(id);await enqueueCatalog(id,true);return {id,status:'QUEUED',paidAIRequiresConfiguration:true};}
 @Get('media/:id/thumbnail')async thumbnail(@Param('id')id:string,@Req()req:any,@Res()res:any){const buffer=thumbnailAsset(await mediaRequired(id));res.status(200).set({'Content-Type':'image/jpeg','Content-Length':String(buffer.length),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});req.method==='HEAD'?res.end():res.end(buffer);}
 @Get('media/:id/preview')async mediaPreview(@Param('id')id:string,@Req()req:any,@Res()res:any){const m=await mediaRequired(id);const remote=m.preview_remote;if(typeof remote!=='string'||!remote.startsWith('system/catalog/'+id+'/'))throw new EngineError('PREVIEW_NOT_AVAILABLE','Private derived preview unavailable');return servePrivateFile(req,res,await acquirePreview(remote));}
 @Get('storage/list')listStorage(@Query()query:Record<string,string>){if(Object.keys(query).some(k=>k!=='folder')||!query.folder)throw new EngineError('INVALID_REQUEST','Folder required');safeRelative(query.folder);if(!/^(inbox|library|assets)(\/|$)/.test(query.folder))throw new EngineError('INVALID_PATH','Storage listing root denied');return storage({operation:'list',folder:query.folder});}
 @Post('uploads')async upload(@Req()req:any,@Query('projectId')p:string,@Query('name')name:string,@Res()res:any){const result=await receiveUpload(req,projectId(p)??'',name);return res.status(202).json(result);}
 @Get('uploads')async uploads(@Query('projectId')p?:string){return (await db.query('SELECT id,project_id,remote_path,size_bytes,status,error,created_at,updated_at FROM editorial_uploads WHERE($1::text IS NULL OR project_id=$1)ORDER BY created_at DESC LIMIT 100',[projectId(p)??null])).rows;}
 @Get('runs')runs(@Query()query:Record<string,string>){if(Object.keys(query).some(k=>!['projectId','limit','offset'].includes(k)))throw new EngineError('INVALID_REQUEST','Unknown run filter');const limit=editorialPage(query.limit,50,100);if(limit<1)throw new EngineError('INVALID_REQUEST','Positive limit required');return editorialService.runs(projectId(query.projectId),limit,editorialPage(query.offset,0,100000));}
 @Post('runs')async createRun(@Body()body:unknown){const run=await editorialService.createRun(object(body));await enqueueEditorialRun(run.id);return safeRun(run);}
 @Get('runs/:id')async run(@Param('id')id:string){const run=await editorialService.run(id);const render=run.render_job_id?await engine.get(run.render_job_id):null;return {...safeRun(run),render:render?{id:render.id,status:render.status,progress:render.progress,step:render.step,error:render.error?.code?{code:render.error.code}:null}:null};}
 @Post('runs/:id/cancel')cancel(@Param('id')id:string){return editorialService.cancelRun(id);}
 @Post('runs/:id/retry')async retry(@Param('id')id:string){const run=await editorialService.retryRun(id);await enqueueEditorialRun(id);return run;}
 @Post('runs/:id/revise')async revise(@Param('id')id:string,@Body()body:unknown){const run=await editorialService.revise(id,object(body));await enqueueEditorialRun(id);return run;}
 @Post('runs/:id/render')async render(@Param('id')id:string){const run=await submitRunRender(id);await enqueueEditorialRun(id);return run;}
 @Post('runs/:id/generate-caption')caption(@Param('id')id:string,@Body()body:unknown){return generateRunCaption(id,{},object(body));}
 @Post('runs/:id/prepare-publication')prepare(@Param('id')id:string){return prepareRunPublication(id);}
 @Post('runs/:id/approve')approve(@Param('id')id:string,@Body()body:unknown){return editorialService.approveReview(id,object(body));}
 @Post('runs/:id/feedback')feedback(@Param('id')id:string,@Body()body:unknown){return editorialService.feedback(id,object(body));}
 @Patch('runs/:id/content')content(@Param('id')id:string,@Body()body:unknown){return editorialService.updateContent(id,object(body));}
 @Get('runs/:id/preview')async runPreview(@Param('id')id:string,@Query('kind')kind='video',@Query('index')index?:string,@Req()req?:any,@Res()res?:any){const run=await editorialService.run(id);let outputs=run.result?.artifacts;if(!outputs&&run.render_job_id){const render=await engine.get(run.render_job_id);if(render.status==='COMPLETED')outputs=render.result?.outputs;}const artifact=selectRunArtifact(outputs,kind,editorialPage(index,0,19));return servePrivateFile(req,res,await acquirePreview(artifact.remote,artifact.sha256));}
 @Get('memories')memories(@Query('projectId')p?:string){return editorialService.memories(projectId(p));}
 @Post('memories')addMemory(@Body()body:unknown){return editorialService.addMemory(object(body));}
 @Patch('memories/:id')updateMemory(@Param('id')id:string,@Body()body:unknown){return editorialService.updateMemory(id,object(body));}
 @Delete('memories/:id')deleteMemory(@Param('id')id:string){return editorialService.updateMemory(id,{active:false});}
 @Get('calendar')calendar(@Query('projectId')p?:string){return editorialService.calendar(projectId(p));}
 @Get('activity')activity(@Query('projectId')p?:string){return editorialService.activity(projectId(p));}
 @Get('settings')settings(){return editorialService.settings();}
 @Patch('settings')setSettings(@Body()body:unknown){return editorialService.updateSettings(object(body));}
 @Get('ai/settings')aiSettings(){return getAISettings();}
 @Put('ai/settings')async setAI(@Body()body:unknown){const {confirmCost,...input}=object(body);if(input.paidEnabled===true&&confirmCost!==true)throw new EngineError('CONFIRMATION_REQUIRED','Explicit authorization for paid calls required');const result=await setAISettings(input);await editorialEvent(null,null,'OPERATOR_AI_SETTINGS_CHANGED',{provider:result.provider,paidEnabled:result.paidEnabled});return result;}
 @Post('ai/connection')connection(){return testAIConnection();}
 @Get('ai/usage')aiUsage(@Query('projectId')p?:string){return getAIUsage(projectId(p));}
 @Get('notifications')notifications(){return editorialService.notifications();}
 @Post('notifications/:id/read')async readNotification(@Param('id')id:string){const r=await db.query('UPDATE editorial_notifications SET read_at=now()WHERE id=$1 RETURNING *',[uuid(id)]);if(!r.rows[0])throw new EngineError('JOB_NOT_FOUND','Notification not found');return r.rows[0];}
 @Get('policies')async policies(){return {settings:await editorialService.settings(),authorizations:(await db.query('SELECT * FROM editorial_authorizations ORDER BY created_at DESC LIMIT 100')).rows};}
 @Post('authorizations')authorization(@Body()body:unknown){return createAuthorization(object(body));}
 @Post('authorizations/:id/activate')activate(@Param('id')id:string,@Body()body:unknown){return activateAutonomous(uuid(id),object(body));}
 @Delete('authorizations/:id')async revokeAuthorization(@Param('id')id:string){const result=await db.query('UPDATE editorial_authorizations SET active=false WHERE id=$1 RETURNING *',[uuid(id)]);if(!result.rows[0])throw new EngineError('JOB_NOT_FOUND','Authorization not found');await editorialEvent(null,result.rows[0].project_id,'OPERATOR_AUTHORIZATION_REVOKED',{id});return result.rows[0];}
 @Get('audio')async audio(){return (await db.query('SELECT * FROM editorial_audio ORDER BY created_at DESC LIMIT 500')).rows;}
 @Post('audio')async addAudio(@Body()body:unknown){const b=audioInput(body),id=randomUUID();const r=await db.query('INSERT INTO editorial_audio(id,remote_path,name,duration,origin,license,restrictions,authorized,tags)VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)RETURNING *',[id,b.remote_path,b.name,b.duration??null,b.origin,b.license,b.restrictions,b.authorized,JSON.stringify(b.tags)]);await editorialEvent(null,null,'OPERATOR_AUDIO_REGISTERED',{id,authorized:b.authorized});return r.rows[0];}
 @Patch('audio/:id')async updateAudio(@Param('id')id:string,@Body()body:unknown){const old=(await db.query('SELECT remote_path,name,duration,origin,license,restrictions,authorized,tags FROM editorial_audio WHERE id=$1',[uuid(id)])).rows[0];if(!old)throw new EngineError('JOB_NOT_FOUND','Audio asset not found');const b=audioInput(body,old);const result=await db.query('UPDATE editorial_audio SET remote_path=$2,name=$3,duration=$4,origin=$5,license=$6,restrictions=$7,authorized=$8,tags=$9 WHERE id=$1 RETURNING *',[id,b.remote_path,b.name,b.duration??null,b.origin,b.license,b.restrictions,b.authorized,JSON.stringify(b.tags)]);await editorialEvent(null,null,'OPERATOR_AUDIO_LICENSE_UPDATED',{id,authorized:b.authorized});return result.rows[0];}
 @Get('tools')tools(){return {tools:editorialTools.map(name=>({name,runScoped:true,operatorApproval:false})),privilegedToolsAvailable:false};}
 @Post('tools/:name')tool(@Param('name')name:string,@Body()body:unknown){const b=z.object({runId:z.string().uuid(),projectId:z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/),input:z.record(z.string(),z.unknown()).default({})}).strict().parse(object(body));return executeEditorialTool(name,b.input,{runId:b.runId,projectId:b.projectId});}
}
