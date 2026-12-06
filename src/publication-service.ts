import {randomUUID} from 'node:crypto';
import {db} from './db';
import {EngineError} from './contracts';
import {parsePublication,publicationHash,approvalMatches,scheduleInstant,validId,captionText} from './publication-contracts';
import {audit,publishingSettings} from './publication-db';
import {enqueuePublication} from './publication-queue';
import {describeArtifacts,cleanupArtifacts} from './publication-artifacts';
import {revokeDeliveries} from './media-delivery';
import {InstagramProvider} from './instagram';
import {instagramConfig} from './instagram';
import {accountToken,getAccount,validateConnection,listAccounts} from './social-accounts';

const editable=['DRAFT','AWAITING_APPROVAL','APPROVED','VALIDATION_FAILED','REJECTED','TEST_COMPLETED'];
const mutable=['DRAFT','AWAITING_APPROVAL','APPROVED','VALIDATION_FAILED','REJECTED','TEST_COMPLETED','SCHEDULED'];
export class PublicationService{
 async pin(input:unknown){const p=parsePublication(input),a=await describeArtifacts(p);return parsePublication({...p,media:p.media.map((m,i)=>{if(m.sha256&&m.sha256!==a.media[i].sha256)throw new EngineError('ARTIFACT_CONFLICT','Selected artifact changed');return{...m,sha256:a.media[i].sha256};}),...(p.cover?{cover:{...p.cover,sha256:a.cover!.sha256}}:{})});}
 async get(id:string){const row=(await db.query('SELECT * FROM publication_plans WHERE id=$1',[validId(id)])).rows[0];if(!row)throw new EngineError('JOB_NOT_FOUND','Publication not found');return row;}
 async list(limit=20,offset=0,history=false){return (await db.query(`SELECT id,plan,version,plan_hash,status,result,error,created_at,updated_at FROM publication_plans ${history?"WHERE status='PUBLISHED'":''} ORDER BY created_at DESC LIMIT $1 OFFSET $2`,[Math.min(100,limit),offset])).rows;}
 async logs(id:string,limit=100,offset=0){await this.get(id);return(await db.query('SELECT * FROM publication_audit_logs WHERE publication_id=$1 ORDER BY id DESC LIMIT $2 OFFSET $3',[id,Math.min(500,limit),offset])).rows;}
 async draft(input:unknown,key:string|undefined,correlationId:string){
  const plan=await this.pin(input),hash=publicationHash(plan);key=key||hash;if(!/^[a-zA-Z0-9_.-]{1,200}$/.test(key))throw new EngineError('INVALID_REQUEST','Invalid idempotency key');
  const c=await db.connect();let id=randomUUID();try{await c.query('BEGIN');await c.query('SELECT pg_advisory_xact_lock(88122027)');
   const old=(await c.query('SELECT * FROM publication_plans WHERE idempotency_key=$1',[key])).rows[0];if(old){if(old.initial_hash!==hash)throw new EngineError('IDEMPOTENCY_CONFLICT','Key belongs to a different original plan');await c.query('COMMIT');return old;}
   await c.query(`INSERT INTO publication_plans(id,idempotency_key,initial_hash,plan,original,plan_hash,created_by,correlation_id)VALUES($1,$2,$3,$4,$5,$3,'internal-operator',$6)`,[id,key,hash,plan,input,correlationId]);
   await c.query(`INSERT INTO publication_plan_versions(publication_id,version,plan,plan_hash,actor)VALUES($1,1,$2,$3,'internal-operator')`,[id,plan,hash]);
   await c.query(`INSERT INTO publication_audit_logs(publication_id,event,actor,details)VALUES($1,'DRAFT_CREATED','internal-operator',$2)`,[id,{version:1,hash,correlationId}]);
   await c.query('COMMIT');
  }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}return this.get(id);
 }
 async update(id:string,input:unknown){
  const plan=await this.pin(input),hash=publicationHash(plan),c=await db.connect();try{await c.query('BEGIN');const row=(await c.query('SELECT * FROM publication_plans WHERE id=$1 FOR UPDATE',[validId(id)])).rows[0];if(!row)throw new EngineError('JOB_NOT_FOUND','Publication not found');if(!editable.includes(row.status))throw new EngineError('STATE_CONFLICT','Cancel scheduled work before editing; active plans are immutable');
   const version=row.version+1;await c.query("UPDATE publication_plans SET plan=$2,plan_hash=$3,version=$4,status='DRAFT',result=null,error=null,updated_at=now()WHERE id=$1",[id,plan,hash,version]);
   await c.query(`INSERT INTO publication_plan_versions(publication_id,version,plan,plan_hash,actor)VALUES($1,$2,$3,$4,'internal-operator')`,[id,version,plan,hash]);await c.query(`INSERT INTO publication_audit_logs(publication_id,event,actor,details)VALUES($1,'PLAN_UPDATED_APPROVAL_INVALIDATED','internal-operator',$2)`,[id,{version,hash}]);await c.query('COMMIT');
  }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}return this.get(id);
 }
 async validate(input:unknown,dryRun=false){
  const plan=await this.pin(input),artifacts=await describeArtifacts(plan);let connection:any=null,limits:any=null,account:any=null;const warnings:string[]=[];
  try{account=await getAccount(plan.accountId);connection=await validateConnection(plan.accountId);if(account.status==='CONNECTED'){limits=await(await this.provider(plan.accountId)).getLimits(account.external_id);}}catch(e){warnings.push('Account verification unavailable: '+safeError(e).code);}
  const connected=connection?.status==='CONNECTED'||connection?.connected===true||connection?.valid===true;
  if(!connected)warnings.push('No validated professional account/permissions; real publishing unavailable');
  return {valid:true,plan,planHash:publicationHash(plan),artifacts,artifactsInspected:false,account:account?{id:account.id,username:account.username,status:connection?.status||account.status}:null,connection,limits,accountValidated:connected,readyForRealPublication:false,warnings:[...warnings,'Full media inspection occurs in prepared Test/Supervised execution; this dry-run verifies plan/provenance only'],dryRun,remoteMutations:false,mode:(await publishingSettings()).mode};
 }
 async preview(id:string){const p=await this.get(id);const approvals=(await db.query('SELECT version,plan_hash,decision,mode,actor,created_at FROM publication_approvals WHERE publication_id=$1 ORDER BY id DESC LIMIT 1',[id])).rows;
  return {id:p.id,version:p.version,planHash:p.plan_hash,status:p.status,accountId:p.plan.accountId,type:p.plan.type,title:p.plan.title,caption:captionText(p.plan),media:p.plan.media,cover:p.plan.cover??null,preparedArtifacts:p.result?.artifacts??null,options:p.plan.options,scheduledAt:p.plan.publication.scheduledAt,timezone:p.plan.publication.timezone,approval:approvals[0]??null,approved:approvalMatches(approvals[0],p.version,p.plan_hash)&&approvals[0]?.mode===(await this.settings()).mode,validation:await this.validate(p.plan,true),publicationSideEffects:false};}
 async approve(id:string,body:any){
  if(body?.confirm!==true)throw new EngineError('CONFIRMATION_REQUIRED','Explicit confirm:true with version and planHash required');
  // Prepare all available evidence before binding approval; real dispatch validates again.
  const row=await this.get(id);await describeArtifacts(row.plan);
  const settings=await publishingSettings(),c=await db.connect();try{await c.query('BEGIN');const p=(await c.query('SELECT * FROM publication_plans WHERE id=$1 FOR UPDATE',[id])).rows[0];
   if(!editable.includes(p.status)||body.version!==p.version||body.planHash!==p.plan_hash)throw new EngineError('APPROVAL_CONFLICT','Preview changed or publication is already active');
   await c.query(`INSERT INTO publication_approvals(publication_id,version,plan_hash,decision,mode,actor)VALUES($1,$2,$3,'APPROVED',$4,'internal-operator')`,[id,p.version,p.plan_hash,settings.mode]);
   await c.query("UPDATE publication_plans SET status='APPROVED',updated_at=now()WHERE id=$1",[id]);await c.query('COMMIT');
  }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}await audit(id,'APPROVED',{version:row.version,hash:row.plan_hash,mode:settings.mode});return this.get(id);
 }
 async reject(id:string){return this.terminal(id,'REJECTED');}
 async setSchedule(id:string,body:any){
  if(body?.confirm!==true)throw new EngineError('CONFIRMATION_REQUIRED','Explicit confirmation required');const when=scheduleInstant(body.scheduledAt,body.timezone||(await this.get(id)).plan.publication.timezone);if(when.getTime()<Date.now()+1000)throw new EngineError('INVALID_SCHEDULE','Schedule must be in future');
  const c=await db.connect();try{await c.query('BEGIN');const p=(await c.query('SELECT * FROM publication_plans WHERE id=$1 FOR UPDATE',[validId(id)])).rows[0];if(!p||!mutable.includes(p.status)||p.version!==body.version||p.plan_hash!==body.planHash)throw new EngineError('STATE_CONFLICT','Reviewed version changed or publication active');
   const plan=parsePublication({...p.plan,publication:{...p.plan.publication,scheduledAt:body.scheduledAt,timezone:body.timezone||p.plan.publication.timezone}}),hash=publicationHash(plan),version=p.version+1;
   await c.query("UPDATE publication_plans SET plan=$2,plan_hash=$3,version=$4,status='AWAITING_APPROVAL',updated_at=now()WHERE id=$1",[id,plan,hash,version]);await c.query("UPDATE publication_jobs SET status='CANCELLED',generation=generation+1 WHERE publication_id=$1",[id]);await c.query("INSERT INTO publication_plan_versions(publication_id,version,plan,plan_hash,actor)VALUES($1,$2,$3,$4,'internal-operator')",[id,version,plan,hash]);await c.query('COMMIT');
  }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}await audit(id,'SCHEDULE_CHANGED_APPROVAL_INVALIDATED',{scheduledAt:body.scheduledAt});return{...await this.get(id),requiresApproval:true};
 }
 async cancel(id:string){return this.terminal(id,'CANCELLED');}
 async cleanup(id:string){const p=await this.get(id);if(!['FAILED','CANCELLED','REJECTED','TEST_COMPLETED','PUBLISHED'].includes(p.status))throw new EngineError('STATE_CONFLICT','Cleanup requires terminal, unambiguous publication');await revokeDeliveries(id);const result=await cleanupArtifacts(id);await audit(id,'CACHE_CLEANUP',{released:result.released,retainedCount:result.retained?.length??0});return result;}
 async terminal(id:string,status:string){const p=await this.get(id);if(!mutable.includes(p.status))throw new EngineError('STATE_CONFLICT','Remote work may already be in progress; reconcile first');const c=await db.connect();try{await c.query('BEGIN');const r=await c.query('UPDATE publication_plans SET status=$2,updated_at=now()WHERE id=$1 AND status=ANY($3) RETURNING id',[id,status,mutable]);if(!r.rowCount)throw new EngineError('STATE_CONFLICT','Publication state changed');await c.query("UPDATE publication_jobs SET status='CANCELLED',generation=generation+1 WHERE publication_id=$1",[id]);await c.query('COMMIT');}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}await audit(id,status);return this.get(id);}
 async publish(id:string,body:any,at?:string){
  if(body?.confirm!==true)throw new EngineError('CONFIRMATION_REQUIRED','Explicit confirm:true required');
  const p=await this.get(id),settings=await publishingSettings();
  if(body.version!==p.version||body.planHash!==p.plan_hash)throw new EngineError('APPROVAL_CONFLICT','Version/hash must match reviewed preview');
  if(at!==undefined&&at!==p.plan.publication.scheduledAt||body.timezone&&body.timezone!==p.plan.publication.timezone)throw new EngineError('APPROVAL_CONFLICT','Schedule/timezone must be part of the approved plan');
  const target=at||p.plan.publication.scheduledAt;const when=target?scheduleInstant(target,p.plan.publication.timezone):new Date();if(target&&when.getTime()<Date.now()+1000)throw new EngineError('INVALID_SCHEDULE','Schedule must be in the future');
  if(settings.mode==='SUPERVISED'){const a=await getAccount(p.plan.accountId);if(!settings.enabled||!a.publishing_enabled)throw new EngineError('PUBLISHING_PAUSED','Global and account publishing must be explicitly enabled');}
  if(settings.mode==='SUPERVISED'&&p.plan.projectId){const {checkEditorialPublication}=await import('./editorial-policy');await checkEditorialPublication(p);}
  const c=await db.connect();try{await c.query('BEGIN');const row=(await c.query('SELECT * FROM publication_plans WHERE id=$1 FOR UPDATE',[id])).rows[0];
   if(!['APPROVED','TEST_COMPLETED','SCHEDULED'].includes(row.status)||row.version!==p.version)throw new EngineError('STATE_CONFLICT','Publication must have an unchanged approved plan');
   const approval=(await c.query('SELECT * FROM publication_approvals WHERE publication_id=$1 ORDER BY id DESC LIMIT 1',[id])).rows[0];
   if(!approvalMatches(approval,row.version,row.plan_hash)||approval.mode!==settings.mode)throw new EngineError('APPROVAL_CONFLICT','Approval required for current version and operational mode');
   await c.query(`INSERT INTO publication_jobs(publication_id,scheduled_at,timezone,mode)VALUES($1,$2,$3,$4)ON CONFLICT(publication_id)DO UPDATE SET scheduled_at=$2,timezone=$3,mode=$4,status='QUEUED',generation=publication_jobs.generation+1,attempts=0,next_attempt_at=null`,[id,when,body.timezone||p.plan.publication.timezone,settings.mode]);
   await c.query("UPDATE publication_plans SET status='SCHEDULED',error=null,updated_at=now()WHERE id=$1",[id]);await c.query('COMMIT');
  }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  await audit(id,at?'SCHEDULED':'EXECUTION_REQUESTED',{scheduledAt:when.toISOString(),mode:settings.mode});const job=(await db.query('SELECT * FROM publication_jobs WHERE publication_id=$1',[id])).rows[0];await enqueuePublication(job);return this.get(id);
 }
 async settings(){return publishingSettings();}
 async pause(accountId?:string){if(accountId){await getAccount(accountId);await db.query('UPDATE social_accounts SET publishing_enabled=false WHERE id=$1',[accountId]);}else await db.query("UPDATE publication_settings SET value=jsonb_set(value,'{enabled}','false'),updated_at=now()WHERE id='global'");await audit(null,'PUBLISHING_PAUSED',{scope:accountId||'global'});return this.settings();}
 async resume(body:any){if(body?.confirm!==true)throw new EngineError('CONFIRMATION_REQUIRED','Explicit confirm:true required');if(body.mode==='AUTONOMOUS')throw new EngineError('CAPABILITY_UNSUPPORTED','Autonomous mode is disabled in Phase 2');
  if(body.accountId){const account=await validateConnection(body.accountId);if(account.status!=='CONNECTED')throw new EngineError('ACCOUNT_UNAVAILABLE','Validated connected account required');await db.query('UPDATE social_accounts SET publishing_enabled=true WHERE id=$1 AND status=\'CONNECTED\'',[body.accountId]);}
  else {if(!['TEST','SUPERVISED'].includes(body.mode))throw new EngineError('INVALID_REQUEST','mode TEST or SUPERVISED required');await db.query("UPDATE publication_settings SET value=$1,updated_at=now()WHERE id='global'",[{mode:body.mode,enabled:body.mode==='SUPERVISED'}]);}
  await audit(null,'PUBLISHING_SETTINGS_CHANGED',{scope:body.accountId||'global',mode:body.mode??null});return this.settings();}
 async provider(accountId:string){return new InstagramProvider(await accountToken(accountId));}
 async insights(id:string){const p=await this.get(id);if(p.status!=='PUBLISHED'||!p.result?.remoteMediaId)throw new EngineError('CAPABILITY_UNSUPPORTED','Insights require confirmed published content');const data=await(await this.provider(p.plan.accountId)).getInsights(p.result.remoteMediaId,p.plan.type);await db.query('INSERT INTO publication_insights(publication_id,snapshot)VALUES($1,$2)',[id,data]);await audit(id,'INSIGHTS_SNAPSHOT');return data;}
 async health(){const s=await this.settings(),accounts=await listAccounts(),counts=(await db.query(`SELECT count(*)FILTER(WHERE status='SCHEDULED')::int scheduled,count(*)FILTER(WHERE status IN('PREPARING_MEDIA','CREATING_CONTAINER','PROCESSING','READY_TO_PUBLISH','PUBLISHING'))::int running,count(*)FILTER(WHERE status='FAILED')::int failed,count(*)FILTER(WHERE status='PUBLICATION_UNKNOWN')::int unknown FROM publication_plans`)).rows[0];const delivery=(await db.query('SELECT count(*)::int n FROM media_delivery_tokens WHERE revoked=false AND expires_at>now()')).rows[0];
  const runtime=(await db.query("SELECT name,value,updated_at FROM media_runtime WHERE name IN('publication-worker','publication-public','publication-public-origin')")).rows;
  const alive=(name:string)=>runtime.some(r=>r.name===name&&Date.now()-new Date(r.updated_at).getTime()<30000);
  const origin=runtime.find(r=>r.name==='publication-public-origin');const publiclyValidated=origin?.value?.reachable===true&&Date.now()-new Date(origin.updated_at).getTime()<3600_000;
  let configured=false;try{await instagramConfig();configured=true;}catch{}
  return {publication:{provider:'instagram',configured,operational:alive('publication-worker'),mode:s.mode,publishingEnabled:s.enabled,connectedAccounts:Array.isArray(accounts)?accounts.filter((a:any)=>a.status==='CONNECTED'&&new Date(a.token_expires_at).getTime()>Date.now()).length:0,permissionsLiveVerified:false,realPublicationValidated:await db.query('SELECT 1 FROM published_content LIMIT 1').then(r=>Boolean(r.rowCount)),...counts},mediaDelivery:{activeTokens:delivery.n,available:alive('publication-public')&&publiclyValidated,localAvailable:alive('publication-public'),publicReachabilityValidated:publiclyValidated}};
 }
}
export function safeError(e:unknown){return{code:e instanceof EngineError?e.code:typeof(e as any)?.code==='string'?(e as any).code:'PUBLICATION_ERROR',message:e instanceof EngineError?e.message:'Publication operation failed; inspect safe audit records'};}
