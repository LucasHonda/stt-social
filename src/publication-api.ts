import {Body,Controller,Get,Post,Patch,Delete,Param,Query,Req} from '@nestjs/common';
import {ApiBearerAuth} from '@nestjs/swagger';
import {EngineError} from './contracts';
import {audit} from './publication-db';
import {PublicationService} from './publication-service';
import {InstagramProvider,instagramConfig} from './instagram';
import {listAccounts,getAccount,connectInstagram,refreshAccount,disconnectAccount,validateConnection} from './social-accounts';
import {reconcileUnknown} from './publication-pipeline';
import {parsePublicationTool} from './publication-tools';
export const publications=new PublicationService();
function page(value:string|undefined,fallback:number){const n=value===undefined?fallback:Number(value);if(!Number.isInteger(n)||n<0)throw new EngineError('INVALID_REQUEST','Invalid pagination');return n;}
function key(req:any){return req.headers['idempotency-key'];}
async function accountProvider(id:string){const a=await getAccount(id);if(!a)throw new EngineError('JOB_NOT_FOUND','Account not found');return {account:a,provider:await publications.provider(id)};}
@ApiBearerAuth()
@Controller()
export class PublicationController{
 @Get('social/providers')async providers(){let configured=false,login:any='instagram';try{login=(await instagramConfig()).login;configured=true;}catch{}return {providers:[{...await new InstagramProvider('',fetch,'v26.0',undefined,login).getCapabilities(),name:'instagram',configured,mixedCarousels:false}],autonomousEnabled:false};}
 @Get('social/accounts')accounts(@Query('limit')limit?:string,@Query('offset')offset?:string){return listAccounts(page(limit,20),page(offset,0));}
 @Get('social/accounts/:id')account(@Param('id')id:string){return getAccount(id);}
 @Get('social/accounts/:id/profile')async profile(@Param('id')id:string){const {account,provider}=await accountProvider(id);return provider.getProfile(account.external_id);}
 @Get('social/accounts/:id/capabilities')async capabilities(@Param('id')id:string){const account=await getAccount(id),settings=await publications.settings();return {...await new InstagramProvider('',fetch,'v26.0',undefined,account.settings?.login==='unified'?'unified':'instagram').getCapabilities(),mixedCarousels:false,accountStatus:account.status,permissionsVerification:account.permissionsVerification,tokenExpiresAt:account.token_expires_at,publishingEnabledByAccount:account.publishing_enabled,globalMode:settings.mode,globalPublishingEnabled:settings.enabled};}
 @Get('social/accounts/:id/permissions')async permissions(@Param('id')id:string){const a=await getAccount(id);return {accountId:id,permissions:a.permissions,source:'oauth-granted-scopes',authorizedAt:a.authorized_at,liveVerified:false};}
 @Get('social/accounts/:id/limits')async limits(@Param('id')id:string){const {account,provider}=await accountProvider(id);return provider.getLimits(account.external_id);}
 @Post('social/accounts/instagram/connect')async connect(){const result=await connectInstagram();await audit(null,'OAUTH_AUTHORIZATION_STARTED');return result;}
 @Post('social/accounts/:id/refresh')async refresh(@Param('id')id:string){const result=await refreshAccount(id);await audit(null,'ACCOUNT_TOKEN_REFRESHED',{accountId:id});return result;}
 @Post('social/accounts/:id/validate')async validateAccount(@Param('id')id:string){const result=await validateConnection(id);await audit(null,'ACCOUNT_VALIDATED',{accountId:id});return result;}
 @Post('social/accounts/:id/disconnect')async disconnect(@Param('id')id:string){const result=await disconnectAccount(id);await audit(null,'ACCOUNT_DISCONNECTED',{accountId:id});return result;}
 @Post('publications/validate')validate(@Body()body:unknown){return publications.validate(body);}
 @Post('publications/dry-run')dryRun(@Body()body:unknown){return publications.validate(body,true);}
 @Post('publications/drafts')draft(@Body()body:unknown,@Req()req:any){return publications.draft(body,key(req),req.correlationId);}
 @Get('publications/drafts')drafts(@Query('limit')limit?:string,@Query('offset')offset?:string){return publications.list(page(limit,20),page(offset,0));}
 @Get('publications/drafts/:id')getDraft(@Param('id')id:string){return publications.get(id);}
 @Patch('publications/drafts/:id')update(@Param('id')id:string,@Body()body:unknown){return publications.update(id,body);}
 @Delete('publications/drafts/:id')deleteDraft(@Param('id')id:string){return publications.cancel(id);}
 @Get('publications/history')history(@Query('limit')limit?:string,@Query('offset')offset?:string){return publications.list(page(limit,20),page(offset,0),true);}
 @Get('publications/:id/preview')preview(@Param('id')id:string){return publications.preview(id);}
 @Post('publications/:id/approve')approve(@Param('id')id:string,@Body()body:unknown){return publications.approve(id,body);}
 @Post('publications/:id/reject')reject(@Param('id')id:string){return publications.reject(id);}
 @Post('publications/:id/publish')publish(@Param('id')id:string,@Body()body:unknown){return publications.publish(id,body);}
 @Post('publications/:id/schedule')async schedule(@Param('id')id:string,@Body()body:any){if(typeof body?.scheduledAt!=='string')throw new EngineError('INVALID_SCHEDULE','scheduledAt required');const p=await publications.get(id);if(p.plan.publication.scheduledAt!==body.scheduledAt||body.timezone&&p.plan.publication.timezone!==body.timezone)return publications.setSchedule(id,body);return publications.publish(id,body,body.scheduledAt);}
 @Post('publications/:id/reschedule')reschedule(@Param('id')id:string,@Body()body:any){return this.schedule(id,body);}
 @Post('publications/:id/cancel')cancel(@Param('id')id:string){return publications.cancel(id);}
 @Post('publications/:id/cleanup')cleanup(@Param('id')id:string){return publications.cleanup(id);}
 @Post('publications/:id/reconcile')reconcile(@Param('id')id:string){return reconcileUnknown(id);}
 @Get('publications/:id/status')status(@Param('id')id:string){return publications.get(id);}
 @Get('publications/:id/logs')logs(@Param('id')id:string,@Query('limit')limit?:string,@Query('offset')offset?:string){return publications.logs(id,page(limit,100),page(offset,0));}
 @Get('publications/:id/result')async result(@Param('id')id:string){const p=await publications.get(id);return{id:p.id,status:p.status,result:p.result,error:p.error};}
 @Get('publications/:id/insights')insights(@Param('id')id:string){return publications.insights(id);}
 @Get('publishing/settings')settings(){return publications.settings();}
 @Post('publishing/pause')pause(@Body()body:any){return publications.pause(body?.accountId);}
 @Post('publishing/resume')resume(@Body()body:unknown){return publications.resume(body);}
 @Post('publication-tools/:tool')async tool(@Param('tool')tool:string,@Body()body:any,@Req()req:any){
  body=parsePublicationTool(tool,body);
  let result:unknown;
  switch(tool){
   case'get_instagram_profile':result=await this.profile(body.accountId);break;
   case'get_account_capabilities':result=await this.capabilities(body.accountId);break;
   case'get_account_permissions':result=await this.permissions(body.accountId);break;
   case'get_publication_limits':result=await this.limits(body.accountId);break;
   case'validate_account_connection':result=await this.validateAccount(body.accountId);break;
   case'validate_publication':result=await publications.validate(body.plan);break;
   case'create_draft':result=await publications.draft(body.plan,key(req),req.correlationId);break;
   case'update_draft':result=await publications.update(body.id,body.plan);break;
   case'delete_draft':result=await publications.cancel(body.id);break;
   case'preview_publication':result=await publications.preview(body.id);break;
   case'approve_publication':result=await publications.approve(body.id,body);break;
   case'reject_publication':result=await publications.reject(body.id);break;
   case'publish_photo':case'publish_reel':case'publish_carousel':{
    const p=await publications.get(body.id),expected={publish_photo:'PHOTO',publish_reel:'REEL',publish_carousel:'CAROUSEL'}[tool];if(p.plan.type!==expected)throw new EngineError('INVALID_REQUEST','Publication type mismatch');result=await publications.publish(body.id,body);break;}
   case'schedule_publication':case'reschedule_publication':result=await this.schedule(body.id,body);break;
   case'cancel_publication':result=await publications.cancel(body.id);break;
   case'get_publication_status':result=await publications.get(body.id);break;
   case'list_published_content':result=await publications.list(page(body.limit,20),page(body.offset,0),true);break;
   case'get_post_insights':result=await publications.insights(body.id);break;
   case'pause_publishing':result=await publications.pause(body.accountId);break;
   case'resume_publishing':result=await publications.resume(body);break;
   default:throw new EngineError('CAPABILITY_UNSUPPORTED','Unknown or unsupported publication tool');
  }await audit(null,'TOOL_EXECUTED',{tool,correlationId:req.correlationId});return result;
 }
}
