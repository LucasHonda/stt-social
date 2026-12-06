import 'reflect-metadata';
import { Body, Controller, Get, Post, Param, Query, Req, Module, Catch, ArgumentsHost, ExceptionFilter, HttpException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ApiBearerAuth, ApiOperation, ApiBody, SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { Request } from 'express';
import { readFileSync } from 'node:fs';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { EngineService } from './service';
import { EngineError } from './contracts';
import { validateTimeline, executionPlan,timelineSchema } from './timeline';
import { getPresets } from './presets';
import {PublicationController,publications} from './publication-api';
import {migratePublications} from './publication-db';
import {migrateSocialAccounts} from './social-accounts';
import {migrateDelivery} from './media-delivery';
import {publicationSchema} from './publication-contracts';
import {InstagramError} from './instagram';
import {publicationToolSchemas} from './publication-tools';
import {EditorialController} from './editorial-api';
import {migrateEditorial} from './editorial-db';
import {migrateAI} from './editorial-ai';
import {projectSchema,runRequestSchema} from './editorial-contracts';
const engine=new EngineService();
const mediaBody=z.object({source:z.string().optional(),sources:z.array(z.string()).optional(),options:z.record(z.string(),z.unknown()).default({}),priority:z.number().optional()}).strict();
function normalize(body:unknown,tool:string){const value=mediaBody.parse(body);const sources=value.sources||[value.source||''];return {type:'tool',tool,sources:sources.map(s=>s.startsWith('mega:')?s.slice(5):s),options:value.options,priority:value.priority??10};}
function submit(body:unknown,req:Request){return engine.submit(body,req.header('idempotency-key'),String((req as any).correlationId));}
function page(v:string|undefined,fallback:number){if(v===undefined)return fallback;const n=Number(v);if(!Number.isInteger(n)||n<0)throw new EngineError('INVALID_REQUEST','Pagination must be a nonnegative integer');return n;}
@ApiBearerAuth()
@Controller()
class MediaController{
 @Get('health') async health(){const media=await engine.health(),publication=await publications.health();return {...media,...publication,status:media.status==='healthy'&&publication.publication.operational?'healthy':'degraded'};}
 @Get('media/capabilities') async capabilities(){return {providers:await engine.providers(),presets:getPresets(),schemaVersion:'1.0'};}
 @Get('media/providers') providers(){return engine.providers();}
 @Post('media/inspect') @ApiOperation({summary:'Queue media inspection; source relative to STT-Social'}) inspect(@Body()body:unknown,@Req()req:Request){return submit(normalize(body,'inspect_media'),req);}
 @Post('media/analyze') analyze(@Body()body:unknown,@Req()req:Request){return submit(normalize(body,'analyze_media_quality'),req);}
 @Post('media/frames') frames(@Body()body:unknown,@Req()req:Request){return submit(normalize(body,'extract_frames'),req);}
 @Post('media/scenes') scenes(@Body()body:unknown,@Req()req:Request){return submit(normalize(body,'detect_scenes'),req);}
 @Post('media/tools/:tool') tool(@Param('tool')tool:string,@Body()body:unknown,@Req()req:Request){return submit(normalize(body,tool),req);}
 @Post('timelines/validate') validate(@Body()body:unknown){const timeline=validateTimeline(body);return {valid:true,timeline,duration:executionPlan(timeline).duration,sourcesChecked:false};}
 @Post('timelines/dry-run') dryRun(@Body()body:unknown){return {...executionPlan(validateTimeline(body)),dryRun:true,sourcesChecked:false,note:'Source existence, duration and integrity are validated by the worker before rendering.'};}
 @Post('renders/reel') @ApiBody({schema:{type:'object',properties:{timeline:{type:'object'},outputPrefix:{type:'string'},priority:{type:'integer'}}}}) reel(@Body()body:any,@Req()req:Request){return submit(body?.schemaVersion?{type:'reel',timeline:body}:{...body,type:'reel'},req);}
 @Post('renders/carousel') carousel(@Body()body:any,@Req()req:Request){return submit({...body,type:'carousel'},req);}
 @Get('jobs') jobs(@Query('limit')limit?:string,@Query('offset')offset?:string){return engine.list(page(limit,20),page(offset,0));}
 @Get('jobs/:id') job(@Param('id')id:string){return engine.get(id);}
 @Get('jobs/:id/logs') logs(@Param('id')id:string,@Query('limit')limit?:string,@Query('offset')offset?:string){return engine.logs(id,page(limit,100),page(offset,0));}
 @Get('jobs/:id/result') async result(@Param('id')id:string){const job=await engine.get(id);return {id,status:job.status,result:job.result,error:job.error};}
 @Post('jobs/:id/cancel') cancel(@Param('id')id:string){return engine.cancel(id);}
 @Post('jobs/:id/retry') retry(@Param('id')id:string){return engine.retry(id);}
 @Post('jobs/:id/cleanup') cleanup(@Param('id')id:string){return engine.cleanup(id);}
}
@Catch()
class Errors implements ExceptionFilter{
 catch(error:any,host:ArgumentsHost){
  const http=host.switchToHttp(),req=http.getRequest(),res=http.getResponse();
  const status=error instanceof EngineError?(error.code==='JOB_NOT_FOUND'?404:error.code.includes('CONFLICT')?409:error.code==='BACKPRESSURE'?503:400):error instanceof InstagramError?400:error instanceof z.ZodError?400:error instanceof HttpException?error.getStatus():500;
  const code=error instanceof EngineError||error instanceof InstagramError?error.code:status===500?'INTERNAL_ERROR':'INVALID_REQUEST';
  const message=status===500?'Internal processing error':error.message;
  res.status(status).json({error:{code,message},correlationId:req.correlationId});
 }
}
@Module({controllers:[MediaController,PublicationController,EditorialController]})class ApiModule{}
async function main(){
 const key=readFileSync(process.env.API_KEY_FILE||'/run/secrets/internal_api_key','utf8').trim();
 if(key.length<32)throw new Error('Internal authentication key missing or too short');
 await engine.init();
 await migrateSocialAccounts();await migratePublications();await migrateDelivery();
 await migrateEditorial();await migrateAI();
 const app=await NestFactory.create(ApiModule,{logger:['error','warn']});
 app.use((req:any,res:any,next:()=>void)=>{
  const requested=req.headers['x-correlation-id'];req.correlationId=typeof requested==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(requested)?requested:randomUUID();res.setHeader('x-correlation-id',req.correlationId);
  const token=String(req.headers.authorization||'').replace(/^Bearer /,'');
  if(Buffer.byteLength(token)!==Buffer.byteLength(key)||!timingSafeEqual(Buffer.from(token),Buffer.from(key)))return res.status(401).json({error:{code:'UNAUTHORIZED',message:'Internal bearer token required'},correlationId:req.correlationId});
  next();
 });
 app.useGlobalFilters(new Errors());
 const document=SwaggerModule.createDocument(app,new DocumentBuilder().setTitle('STT Social Media Engine').setVersion('1.0').addBearerAuth().build());
 document.components??={};document.components.schemas??={};
 document.components.schemas.Timeline=z.toJSONSchema(timelineSchema,{target:'openapi-3.0',io:'input'}) as any;
 document.components.schemas.PublicationPlan=z.toJSONSchema(publicationSchema,{target:'openapi-3.0',io:'input'}) as any;
 document.components.schemas.EditorialProject=z.toJSONSchema(projectSchema,{target:'openapi-3.0',io:'input'}) as any;
 document.components.schemas.EditorialRunRequest=z.toJSONSchema(runRequestSchema,{target:'openapi-3.0',io:'input'}) as any;
 for(const [name,schema]of Object.entries(publicationToolSchemas))document.components.schemas['PublicationTool_'+name]=z.toJSONSchema(schema,{target:'openapi-3.0',io:'input'}) as any;
 document.components.schemas.MediaRequest=z.toJSONSchema(mediaBody,{target:'openapi-3.0',io:'input'}) as any;
 const ref=(name:string)=>({$ref:'#/components/schemas/'+name});
 for(const [url,item]of Object.entries(document.paths)){
  if(!item.post)continue;
  let schema:any;
  if(url.startsWith('/timelines/'))schema=ref('Timeline');
  else if(['/publications/validate','/publications/dry-run','/publications/drafts'].includes(url))schema=ref('PublicationPlan');
  else if(url==='/editorial/projects')schema=ref('EditorialProject');
  else if(url==='/editorial/runs')schema=ref('EditorialRunRequest');
  else if(url==='/publication-tools/{tool}')schema={oneOf:Object.keys(publicationToolSchemas).map(name=>ref('PublicationTool_'+name))};
  else if(/^\/publications\/\{id\}\/(approve|publish|schedule|reschedule)$/.test(url))schema={type:'object',required:['confirm','version','planHash',...(/schedule$/.test(url)?['scheduledAt']:[])],properties:{confirm:{type:'boolean',enum:[true]},version:{type:'integer',minimum:1},planHash:{type:'string',pattern:'^[a-f0-9]{64}$'},scheduledAt:{type:'string',format:'date-time'},timezone:{type:'string'}}};
  else if(url==='/publishing/pause')schema={type:'object',properties:{accountId:{type:'string'}}};
  else if(url==='/publishing/resume')schema={type:'object',required:['confirm'],properties:{confirm:{type:'boolean',enum:[true]},mode:{type:'string',enum:['TEST','SUPERVISED']},accountId:{type:'string'}}};
  else if(url.startsWith('/media/'))schema=ref('MediaRequest');
  else if(url==='/renders/reel')schema={oneOf:[ref('Timeline'),{type:'object',required:['timeline'],additionalProperties:false,properties:{timeline:ref('Timeline'),outputPrefix:{type:'string',pattern:'^rendered/reels/[a-zA-Z0-9_-]{1,100}$'},priority:{type:'integer',minimum:1,maximum:100}}}]};
  else if(url==='/renders/carousel')schema={type:'object',required:['sources'],additionalProperties:false,properties:{sources:{type:'array',minItems:1,maxItems:20,items:{type:'string'}},options:{type:'object',additionalProperties:true},outputPrefix:{type:'string',pattern:'^rendered/carousels/[a-zA-Z0-9_-]{1,100}$'},priority:{type:'integer',minimum:1,maximum:100}}};
  if(schema)item.post.requestBody={required:true,content:{'application/json':{schema}}};
  item.post.responses={...item.post.responses,400:{description:'Invalid request/schema/media parameters'},401:{description:'Missing internal authentication'},409:{description:'Idempotency conflict'},503:{description:'Admission/backpressure'}};
 }
 if(document.paths['/publications/drafts/{id}']?.patch)document.paths['/publications/drafts/{id}']!.patch!.requestBody={required:true,content:{'application/json':{schema:ref('PublicationPlan')}}};
 SwaggerModule.setup('docs',app,document,{jsonDocumentUrl:'openapi.json'});
 await app.listen(Number(process.env.PORT||3180),'0.0.0.0');
 process.on('SIGTERM',()=>void app.close().then(()=>process.exit(0)));
 console.log(JSON.stringify({event:'api_ready',port:Number(process.env.PORT||3180),public:false}));
}
main().catch(()=>{console.error(JSON.stringify({event:'api_start_failed'}));process.exit(1);});
