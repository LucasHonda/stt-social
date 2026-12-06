import {randomUUID} from 'node:crypto';
import fs from 'node:fs/promises';
import {db} from './db';
import {EngineError} from './contracts';
import {audit,publishingSettings} from './publication-db';
import {approvalMatches,captionText,mayPublish,parsePublication} from './publication-contracts';
import {prepareArtifacts,cleanupArtifacts} from './publication-artifacts';
import {issueDelivery,revokeDeliveries} from './media-delivery';
import {accountToken,getAccount,validateConnection} from './social-accounts';
import {InstagramProvider} from './instagram';
import {storage,storageBase} from './storage';
import {safeError} from './publication-service';
import {assertResources} from './resources';

// Dependency injection is for fault tests, never selectable over HTTP/config.
export interface PublicationDependencies{provider?:(id:string)=>Promise<any>;prepare?:typeof prepareArtifacts;cleanup?:typeof cleanupArtifacts;issue?:typeof issueDelivery;revoke?:typeof revokeDeliveries;connection?:(id:string)=>Promise<any>;account?:(id:string)=>Promise<any>;manifest?:(id:string,result:any)=>Promise<void>;pollMs?:number;}
const waiting=(ms:number)=>new Promise(r=>setTimeout(r,ms));
export async function runPublication(id:string,generation:number,deps:PublicationDependencies={}){
 const c=await db.connect();let locked=false;
 try{
  locked=(await c.query('SELECT pg_try_advisory_lock(hashtextextended($1,88322026)) locked',[id])).rows[0].locked;if(!locked)return;
  let p=(await db.query('SELECT * FROM publication_plans WHERE id=$1',[id])).rows[0];let job=(await db.query('SELECT * FROM publication_jobs WHERE publication_id=$1',[id])).rows[0];
  if(!p||!job||job.generation!==generation||['CANCELLED','REJECTED','FAILED','TEST_COMPLETED'].includes(p.status))return;
  if(p.status==='PUBLICATION_UNKNOWN')return;
  if(Math.max(new Date(job.scheduled_at).getTime(),job.next_attempt_at?new Date(job.next_attempt_at).getTime():0)>Date.now())return;
  const plan=parsePublication(p.plan),settings=await publishingSettings();
  if(p.result?.remoteMediaId){await finish(id,p.result,plan,deps);return;}
  const approval=(await db.query('SELECT * FROM publication_approvals WHERE publication_id=$1 ORDER BY id DESC LIMIT 1',[id])).rows[0];
  if(!approvalMatches(approval,p.version,p.plan_hash)||approval.mode!==job.mode)throw new EngineError('APPROVAL_CONFLICT','Approved version/mode changed');
  const sent=(await db.query("SELECT * FROM publication_attempts WHERE publication_id=$1 AND operation='media_publish'",[id])).rows[0];
  if(sent){
   if(sent.remote_id){const provider=deps.provider?await deps.provider(plan.accountId):new InstagramProvider(await accountToken(plan.accountId));await confirmPublished(id,sent.remote_id,provider,plan,deps);return;}
   await unknown(id,'PUBLISH_REQUEST_ALREADY_RECORDED');return;
  }
  if(job.mode==='SUPERVISED'){
   const account=deps.account?await deps.account(plan.accountId):await getAccount(plan.accountId);
   if(!mayPublish(settings,account,p.status,true)){await suspend(id,'KILL_SWITCH');return;}
  }
  await c.query('BEGIN');try{
   const claimed=(await c.query('SELECT p.status,j.generation,j.attempts,j.scheduled_at,j.next_attempt_at FROM publication_plans p JOIN publication_jobs j ON j.publication_id=p.id WHERE p.id=$1 FOR UPDATE OF p,j',[id])).rows[0];
   if(claimed.generation!==generation||['CANCELLED','REJECTED','FAILED','PUBLISHED','PUBLICATION_UNKNOWN','TEST_COMPLETED'].includes(claimed.status)){await c.query('ROLLBACK');return;}
   if(Math.max(new Date(claimed.scheduled_at).getTime(),claimed.next_attempt_at?new Date(claimed.next_attempt_at).getTime():0)>Date.now()){await c.query('ROLLBACK');return;}
   if(claimed.attempts>=3)throw new EngineError('RETRY_EXHAUSTED','Three preparation attempts exhausted; manual review required');
   await c.query("UPDATE publication_jobs SET status='RUNNING',attempts=attempts+1,updated_at=now()WHERE publication_id=$1",[id]);
   await c.query("UPDATE publication_plans SET status='PREPARING_MEDIA',updated_at=now()WHERE id=$1",[id]);await c.query('COMMIT');
  }catch(e){await c.query('ROLLBACK');throw e;}
  const provider=deps.provider?await deps.provider(plan.accountId):job.mode==='SUPERVISED'?new InstagramProvider(await accountToken(plan.accountId)):null;
  if(job.mode==='SUPERVISED'){
   await(deps.connection||validateConnection)(plan.accountId);
   const account=deps.account?await deps.account(plan.accountId):await getAccount(plan.accountId);
   const limits=await provider.getLimits(account.external_id),limit=limits?.data?.[0];
   const quota=Number(limit?.config?.quota_total??50),usage=Number(limit?.quota_usage);
   if(!Number.isFinite(usage)||usage>=Math.min(quota,100))throw new EngineError('PUBLICATION_LIMIT','Account publishing quota unavailable or exhausted');
  }
  assertResources();
  await step(id,'PREPARING_MEDIA');
  const prepared=await(deps.prepare||prepareArtifacts)(id,plan);
  if(plan.options.thumbOffset!==undefined&&plan.options.thumbOffset>=Number(prepared.media[0].info.duration)*1000)throw new EngineError('INVALID_THUMB_OFFSET','Thumbnail offset must be inside the Reel duration');
  for(let i=0;i<prepared.media.length;i++){const a=prepared.media[i],sourceSha=(a as any).sourceSha256??a.sha256;if(plan.media[i].sha256&&plan.media[i].sha256!==sourceSha)throw new EngineError('ARTIFACT_CONFLICT','Prepared source differs from approved source SHA-256');await db.query(`INSERT INTO publication_media(publication_id,version,position,remote_path,sha256,size_bytes,role,source_sha256,transport)VALUES($1,$2,$3,$4,$5,$6,'media',$7,$8)ON CONFLICT DO NOTHING`,[id,p.version,i,a.remote,a.sha256,a.size,sourceSha,(a as any).transport??null]);}
  if(prepared.cover){const a=prepared.cover;await db.query(`INSERT INTO publication_media(publication_id,version,position,remote_path,sha256,size_bytes,role)VALUES($1,$2,0,$3,$4,$5,'cover')ON CONFLICT DO NOTHING`,[id,p.version,a.remote,a.sha256,a.size]);}
  if(job.mode==='TEST'){
   const result={testMode:true,simulated:true,publiclyPublished:false,planHash:p.plan_hash,version:p.version,artifacts:prepared.media.map(a=>({remote:a.remote,sha256:a.sha256,size:a.size,sourceSha256:(a as any).sourceSha256??a.sha256,transport:(a as any).transport??null})),caption:captionText(plan),completedAt:new Date().toISOString()};
   await checkedCleanup(id,deps);await db.query("UPDATE publication_plans SET status='TEST_COMPLETED',result=$2,updated_at=now()WHERE id=$1",[id,result]);await db.query("UPDATE publication_jobs SET status='COMPLETED'WHERE publication_id=$1",[id]);await audit(id,'TEST_FINAL_CALL_SIMULATED',{remoteCalls:0,publiclyPublished:false});return;
  }
  const account=deps.account?await deps.account(plan.accountId):await getAccount(plan.accountId);
  await step(id,'CREATING_CONTAINER');
  const urls=[];for(const artifact of prepared.media)urls.push((await(deps.issue||issueDelivery)(id,artifact)).url);
  const cover=prepared.cover?(await(deps.issue||issueDelivery)(id,prepared.cover)).url:undefined;
  const getContainer=async(slot:string,params:any)=>{
   const old=(await db.query('SELECT * FROM publication_remote_containers WHERE publication_id=$1 AND slot=$2',[id,slot])).rows[0];
   if(old){if(Date.now()-new Date(old.created_at).getTime()>23*3600_000)throw new EngineError('CONTAINER_EXPIRED','Remote container reached conservative lifetime');return old.container_id;}
   const attempt=randomUUID();await db.query(`INSERT INTO publication_attempts(id,publication_id,operation,state)VALUES($1,$2,$3,'STARTED')`,[attempt,id,'create_container.'+slot]);
   const created=await provider.createContainer(account.external_id,params);if(!created?.id)throw new EngineError('META_RESPONSE','Missing container ID');
   await db.query('INSERT INTO publication_remote_containers(publication_id,slot,container_id)VALUES($1,$2,$3)',[id,slot,created.id]);await db.query("UPDATE publication_attempts SET state='CONFIRMED',remote_id=$2,completed_at=now()WHERE id=$1",[attempt,created.id]);await audit(id,'CONTAINER_CREATED',{slot,containerId:created.id});return created.id;
  };
  const poll=async(container:string)=>{
   await step(id,'PROCESSING');const timeout=Date.now()+15*60_000;
   for(;;){const status=await provider.containerStatus(container);const code=status.status_code;await db.query('UPDATE publication_remote_containers SET status=$2 WHERE publication_id=$1 AND container_id=$3',[id,code||'UNKNOWN',container]);if(code==='FINISHED')return;if(code==='PUBLISHED')throw new EngineError('PUBLICATION_UNKNOWN','Container already published');if(['ERROR','EXPIRED'].includes(code))throw new EngineError('CONTAINER_'+code,'Remote processing failed');if(Date.now()>timeout)throw new EngineError('PROCESSING_TIMEOUT','Remote processing timeout',true);await waiting(deps.pollMs??60000);}
  };
  let main:string;
  if(plan.type==='CAROUSEL'){
   const children=[];for(let i=0;i<urls.length;i++){const video=/\.mp4$/i.test(plan.media[i].path);const child=await getContainer('child-'+i,{[video?'video_url':'image_url']:urls[i],...(video?{media_type:'VIDEO'}:{}),is_carousel_item:true});await poll(child);children.push(child);}
   main=await getContainer('main',{media_type:'CAROUSEL',children:children.join(','),caption:captionText(plan)});
  }else if(plan.type==='REEL')main=await getContainer('main',{media_type:'REELS',video_url:urls[0],caption:captionText(plan),...(cover?{cover_url:cover}:{}),...(plan.options.shareToFeed!==undefined?{share_to_feed:plan.options.shareToFeed}:{}),...(plan.options.thumbOffset!==undefined?{thumb_offset:plan.options.thumbOffset}:{})});
  else main=await getContainer('main',{image_url:urls[0],caption:captionText(plan)});
  await poll(main);await step(id,'READY_TO_PUBLISH');
  // Linearize pause/dispatch with persisted settings/account/plan row locks.
  await c.query('BEGIN');try{
   const s=(await c.query("SELECT value FROM publication_settings WHERE id='global' FOR UPDATE")).rows[0].value;
   const current=(await c.query('SELECT * FROM publication_plans WHERE id=$1 FOR UPDATE',[id])).rows[0];
   const currentJob=(await c.query('SELECT generation FROM publication_jobs WHERE publication_id=$1 FOR UPDATE',[id])).rows[0];
   const a=deps.account?await deps.account(plan.accountId):(await c.query('SELECT * FROM social_accounts WHERE id=$1 FOR UPDATE',[plan.accountId])).rows[0];
   const approved=(await c.query('SELECT * FROM publication_approvals WHERE publication_id=$1 ORDER BY id DESC LIMIT 1',[id])).rows[0];
   if(currentJob.generation!==generation||!mayPublish(s,a,current.status,approvalMatches(approved,current.version,current.plan_hash)&&approved.mode==='SUPERVISED')){await c.query('ROLLBACK');await suspend(id,'KILL_SWITCH_OR_APPROVAL');return;}
   if(current.plan.projectId){const {checkEditorialPublication}=await import('./editorial-policy');await checkEditorialPublication(current,c);}
   await c.query("INSERT INTO publication_attempts(id,publication_id,operation,state)VALUES($1,$2,'media_publish','SENT')",[randomUUID(),id]);
   await c.query("UPDATE publication_plans SET status='PUBLISHING',updated_at=now()WHERE id=$1",[id]);await c.query('COMMIT');
  }catch(e){await c.query('ROLLBACK');throw e;}
  await audit(id,'PUBLISH_REQUEST_COMMITTED',{containerId:main});
  let published:any;try{published=await provider.publish(account.external_id,main);}catch{await unknown(id,'META_PUBLISH_AMBIGUOUS');return;}
  if(!published?.id){await unknown(id,'META_PUBLISH_NO_ID');return;}
  await db.query("UPDATE publication_attempts SET state='ACKNOWLEDGED',remote_id=$2,completed_at=now()WHERE publication_id=$1 AND operation='media_publish'",[id,published.id]);
  await confirmPublished(id,published.id,provider,plan,deps);
 }catch(e){
  const latest=(await db.query('SELECT status FROM publication_plans WHERE id=$1',[id])).rows[0];if(latest&&['CANCELLED','REJECTED'].includes(latest.status))return;
  const confirmed=(await db.query('SELECT result FROM publication_plans WHERE id=$1',[id])).rows[0]?.result;
  if(confirmed?.remoteMediaId){await db.query("UPDATE publication_jobs SET status='QUEUED',next_attempt_at=now()+interval '60 seconds'WHERE publication_id=$1",[id]);await audit(id,'FINALIZATION_DEFERRED',safeError(e));return;}
  const dispatched=(await db.query("SELECT 1 FROM publication_attempts WHERE publication_id=$1 AND operation='media_publish'",[id])).rowCount;
  if(dispatched){await unknown(id,'RECONCILIATION_REQUIRED');return;}
  const error=safeError(e),job=(await db.query('SELECT * FROM publication_jobs WHERE publication_id=$1',[id])).rows[0];
  if((e as any)?.recoverable&&job?.attempts<3){const seconds=Math.max(Number((e as any).retryAfter)||0,5*2**job.attempts*(0.5+Math.random()/2));await db.query("UPDATE publication_jobs SET status='QUEUED',next_attempt_at=now()+$2*interval '1 second'WHERE publication_id=$1",[id,seconds]);await audit(id,'RETRY_DEFERRED',{...error,seconds});}
  else{await db.query("UPDATE publication_plans SET status='FAILED',error=$2,updated_at=now()WHERE id=$1",[id,error]);await db.query("UPDATE publication_jobs SET status='FAILED'WHERE publication_id=$1",[id]);await(deps.revoke||revokeDeliveries)(id).catch(()=>{});await(deps.cleanup||cleanupArtifacts)(id).catch(()=>{});await audit(id,'FAILED',error);}
 }finally{if(locked)await c.query('SELECT pg_advisory_unlock(hashtextextended($1,88322026))',[id]);c.release();}
}
async function step(id:string,status:string){const r=await db.query("UPDATE publication_plans SET status=$2,updated_at=now()WHERE id=$1 AND status NOT IN('CANCELLED','REJECTED','PUBLISHED','PUBLICATION_UNKNOWN')",[id,status]);if(!r.rowCount)throw new EngineError('STATE_CONFLICT','Publication state changed');await audit(id,status);}
async function suspend(id:string,reason:string){await db.query("UPDATE publication_jobs SET status='QUEUED',next_attempt_at=now()+interval '30 seconds'WHERE publication_id=$1",[id]);await audit(id,'SUSPENDED',{reason});}
async function unknown(id:string,code:string){await db.query("UPDATE publication_plans SET status='PUBLICATION_UNKNOWN',error=$2,updated_at=now()WHERE id=$1",[id,{code,message:'No automatic resend; reconcile remote state or request human verification'}]);await db.query("UPDATE publication_jobs SET status='SUSPENDED'WHERE publication_id=$1",[id]);await audit(id,'PUBLICATION_UNKNOWN',{code});}
async function confirmPublished(id:string,remoteId:string,provider:any,plan:any,deps:PublicationDependencies){
 const media=await provider.getMedia(remoteId);if(String(media?.id)!==String(remoteId))throw new EngineError('META_CONFIRMATION','Remote media confirmation missing');
 const approval=(await db.query("SELECT a.created_at,a.version,a.plan_hash FROM publication_approvals a JOIN publication_plans p ON p.id=a.publication_id AND p.version=a.version AND p.plan_hash=a.plan_hash WHERE a.publication_id=$1 AND a.decision='APPROVED' ORDER BY a.id DESC LIMIT 1",[id])).rows[0];
 if(!approval)throw new EngineError('APPROVAL_CONFLICT','Published plan version has no matching approval');
 const rows=(await db.query('SELECT remote_path,sha256,size_bytes,source_sha256,transport,position,role FROM publication_media WHERE publication_id=$1 AND version=$2 ORDER BY role,position',[id,approval.version])).rows;
 const result={publicationId:id,provider:'instagram',accountId:plan.accountId,type:plan.type,status:'PUBLISHED',remoteMediaId:remoteId,permalink:media.permalink??null,publishedAt:media.timestamp??new Date().toISOString(),approvedAt:approval.created_at,version:approval.version,planHash:approval.plan_hash,artifacts:rows.map(r=>({remote:r.remote_path,sha256:r.sha256,sourceSha256:r.source_sha256,transport:r.transport,size:Number(r.size_bytes),order:r.position,role:r.role})),manifestUploaded:false,cleanupCompleted:false};
 const c=await db.connect();try{await c.query('BEGIN');await c.query("UPDATE publication_plans SET result=$2,status='PUBLISHED',error=null,updated_at=now()WHERE id=$1",[id,result]);await c.query(`INSERT INTO published_content(publication_id,account_id,remote_media_id,permalink,published_at,details)VALUES($1,$2,$3,$4,$5,$6)ON CONFLICT(publication_id)DO UPDATE SET details=$6`,[id,plan.accountId,remoteId,result.permalink,result.publishedAt,result]);await c.query('COMMIT');}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
 await audit(id,'PUBLICATION_CONFIRMED',{remoteMediaId:remoteId,permalink:result.permalink});await finish(id,result,plan,deps);
}
async function finish(id:string,result:any,plan:any,deps:PublicationDependencies){
 if(!result.manifestUploaded){if(deps.manifest)await deps.manifest(id,result);else{
  const jobId='pubmeta-'+id;await storage({operation:'reserve',jobId,bytes:1_048_576});
  const directory=storageBase+'/cache/processing/'+jobId+'/outputs';await fs.mkdir(directory,{recursive:true});await fs.writeFile(directory+'/publication.json',JSON.stringify(result,null,2),{mode:0o600});
  const category=plan.type==='REEL'?'reels':plan.type==='PHOTO'?'photos':'carousels';await storage({operation:'upload',jobId,local:'outputs/publication.json',remote:`published/instagram/${category}/${id}.json`});await storage({operation:'upload',jobId,local:'outputs/publication.json',remote:`system/manifests/publications/${id}.json`});
  const cleaned=await storage({operation:'cleanup-retained',jobId});if(!cleaned.released)throw new EngineError('CACHE_RETAINED','Manifest cleanup retained files',true);
 }result.manifestUploaded=true;await db.query('UPDATE publication_plans SET result=$2 WHERE id=$1',[id,result]);}
 await(deps.revoke||revokeDeliveries)(id);await checkedCleanup(id,deps);result.cleanupCompleted=true;
 await db.query("UPDATE publication_plans SET result=$2,status='PUBLISHED'WHERE id=$1",[id,result]);await db.query("UPDATE publication_jobs SET status='COMPLETED'WHERE publication_id=$1",[id]);await audit(id,'FINALIZED',{manifestUploaded:true,cleanupCompleted:true});
}
async function checkedCleanup(id:string,deps:PublicationDependencies){const result=await(deps.cleanup||cleanupArtifacts)(id);if(!result.released)throw new EngineError('CACHE_RETAINED','Verified cleanup retained files; reservation preserved',true);return result;}
export async function cleanupUnknownPublications(){
 const rows=(await db.query(`SELECT p.id FROM publication_plans p WHERE p.status='PUBLICATION_UNKNOWN' AND p.updated_at<now()-interval '24 hours' AND COALESCE((p.result->>'unknownCleanupCompleted')::boolean,false)=false AND NOT EXISTS(SELECT 1 FROM media_delivery_tokens t WHERE t.publication_id=p.id::text AND t.revoked=false AND t.expires_at>now()) LIMIT 10`)).rows;
 for(const row of rows){const c=await db.connect();let locked=false;try{locked=(await c.query('SELECT pg_try_advisory_lock(hashtextextended($1,88322026)) locked',[row.id])).rows[0].locked;if(!locked)continue;await revokeDeliveries(row.id);const result=await cleanupArtifacts(row.id);if(result.released){await db.query("UPDATE publication_plans SET result=COALESCE(result,'{}'::jsonb)||'{\"unknownCleanupCompleted\":true}'::jsonb WHERE id=$1 AND status='PUBLICATION_UNKNOWN'",[row.id]);await audit(row.id,'UNKNOWN_EXPIRED_CACHE_CLEANED',{automaticResend:false});}}finally{if(locked)await c.query('SELECT pg_advisory_unlock(hashtextextended($1,88322026))',[row.id]);c.release();}}
}
export async function reconcileUnknown(id:string,deps:PublicationDependencies={}){
 const c=await db.connect();await c.query('SELECT pg_advisory_lock(hashtextextended($1,88322026))',[id]);try{
 const p=(await db.query('SELECT * FROM publication_plans WHERE id=$1',[id])).rows[0];if(!p||p.status!=='PUBLICATION_UNKNOWN')throw new EngineError('STATE_CONFLICT','Only ambiguous publication can be reconciled');
 const provider=deps.provider?await deps.provider(p.plan.accountId):new InstagramProvider(await accountToken(p.plan.accountId));
 const sent=(await db.query("SELECT * FROM publication_attempts WHERE publication_id=$1 AND operation='media_publish'",[id])).rows[0];
 if(sent?.remote_id){await confirmPublished(id,sent.remote_id,provider,p.plan,deps);return {confirmed:true,remoteMediaId:sent.remote_id};}
 const container=(await db.query("SELECT * FROM publication_remote_containers WHERE publication_id=$1 AND slot='main'",[id])).rows[0];const remoteStatus=container?await provider.containerStatus(container.container_id):null;
 await audit(id,'RECONCILIATION_UNRESOLVED',{containerId:container?.container_id??null,status:remoteStatus?.status_code??null});
 return {confirmed:false,status:'PUBLICATION_UNKNOWN',remoteContainerStatus:remoteStatus?.status_code??null,humanVerificationRequired:true,automaticResend:false};
 }finally{await c.query('SELECT pg_advisory_unlock(hashtextextended($1,88322026))',[id]);c.release();}
}
