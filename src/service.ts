import { randomUUID } from 'node:crypto';
import { db, migrate, log } from './db';
import { queue,ensureQueued } from './queue';
import { EngineError } from './contracts';
import { JobRequest, parseJobRequest, requestIdentity } from './job-contracts';
import { assertResources, resourceSnapshot } from './resources';
import { storage } from './storage';
export class EngineService{
 async init(){await migrate();await db.query("UPDATE media_jobs SET maintenance=false WHERE maintenance AND status IN ('FAILED','CANCELLED','COMPLETED')");await queue.waitUntilReady();}
 async submit(raw:unknown,key:string|undefined,correlation:string){
  const request=parseJobRequest(raw),hash=requestIdentity(request),idempotency=key||hash;
  if(idempotency.length>200||/[^\x20-\x7e]/.test(idempotency))throw new EngineError('INVALID_REQUEST','Invalid idempotency key');
  const old=(await db.query('SELECT * FROM media_jobs WHERE idempotency_key=$1',[idempotency])).rows[0];
  if(old){if(old.payload_hash!==hash)throw new EngineError('IDEMPOTENCY_CONFLICT','Key already used for a different request');await ensureQueued(old);return old;}
  assertResources();
  const id=randomUUID(),category=request.type==='reel'?'reels':request.type==='carousel'?'carousels':'thumbnails';
  const prefix=request.outputPrefix||'rendered/'+category+'/'+id;
  try{
   const client=await db.connect();
   try{await client.query('BEGIN');await client.query('SELECT pg_advisory_xact_lock(88402026)');const waiting=await client.query("SELECT count(*)::int AS total FROM media_jobs WHERE status='QUEUED'");if(waiting.rows[0].total>=Number(process.env.MAX_PENDING_JOBS||20))throw new EngineError('BACKPRESSURE','Queue admission limit reached',true);
   await client.query('INSERT INTO media_jobs(id,idempotency_key,payload_hash,request,output_prefix,correlation_id,requested_provider)VALUES($1,$2,$3,$4,$5,$6,$7)',[id,idempotency,hash,request,prefix,correlation,request.type==='reel'?(request.timeline as any).render.provider:'cpu']);
   await client.query('COMMIT');}catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
  }catch(e){
   if((e as any).code==='23505'){const concurrent=(await db.query('SELECT * FROM media_jobs WHERE idempotency_key=$1',[idempotency])).rows[0];if(concurrent&&concurrent.payload_hash===hash)return concurrent;throw new EngineError('IDEMPOTENCY_CONFLICT','Output path or key already belongs to another job');}
   throw e;
  }
  await queue.add('media.'+request.type,{id},{jobId:id,priority:request.priority});
  await log(id,{state:'QUEUED',correlationId:correlation});return this.get(id);
 }
 async get(id:string){if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id))throw new EngineError('JOB_NOT_FOUND','Unknown job');const row=(await db.query('SELECT * FROM media_jobs WHERE id=$1',[id])).rows[0];if(!row)throw new EngineError('JOB_NOT_FOUND','Unknown job');return row;}
 async list(limit=20,offset=0){return {items:(await db.query('SELECT * FROM media_jobs ORDER BY created_at DESC LIMIT $1 OFFSET $2',[Math.min(100,Math.max(1,limit)),Math.max(0,offset)])).rows,limit,offset};}
 async logs(id:string,limit=100,offset=0){await this.get(id);return {items:(await db.query('SELECT id,event,created_at FROM media_job_logs WHERE job_id=$1 ORDER BY id LIMIT $2 OFFSET $3',[id,Math.min(500,Math.max(1,limit)),Math.max(0,offset)])).rows,limit,offset};}
 async cancel(id:string){const job=await this.get(id);if(['COMPLETED','FAILED','CANCELLED'].includes(job.status))return job;await db.query('UPDATE media_jobs SET cancel_requested=true WHERE id=$1',[id]);const queued=await queue.getJob(id);if(queued&&await queued.getState()!=='active'){await queued.remove();await db.query("UPDATE media_jobs SET status='CANCELLED',step='CANCELLED',completed_at=now() WHERE id=$1",[id]);}return this.get(id);}
 async retry(id:string){const row=await this.get(id);if(!['FAILED','CANCELLED'].includes(row.status)||row.maintenance)throw new EngineError('INVALID_STATE','Only idle failed/cancelled jobs can retry');parseJobRequest(row.request);assertResources();const old=await queue.getJob(id);if(old&&await old.getState()==='active')throw new EngineError('INVALID_STATE','Previous attempt is still stopping');if(old)await old.remove();const claim=await db.query("UPDATE media_jobs SET status='QUEUED',step='QUEUED',cancel_requested=false,error=NULL,completed_at=NULL,attempts_since_retry=0,progress=NULL WHERE id=$1 AND status IN ('FAILED','CANCELLED') AND NOT maintenance RETURNING *",[id]);if(!claim.rowCount)throw new EngineError('INVALID_STATE','Retry already claimed');await ensureQueued(claim.rows[0]);return this.get(id);}
 async cleanup(id:string){const row=await this.get(id);if(!['FAILED','CANCELLED','COMPLETED'].includes(row.status))throw new EngineError('INVALID_STATE','Only terminal jobs can clean retained cache');const old=await queue.getJob(id);if(old&&await old.getState()==='active')throw new EngineError('INVALID_STATE','Previous attempt is still stopping');const claim=await db.query("UPDATE media_jobs SET maintenance=true WHERE id=$1 AND NOT maintenance AND status IN ('FAILED','CANCELLED','COMPLETED') RETURNING id",[id]);if(!claim.rowCount)throw new EngineError('INVALID_STATE','Maintenance already claimed');try{return await storage({operation:'cleanup-retained',jobId:id});}finally{await db.query('UPDATE media_jobs SET maintenance=false WHERE id=$1',[id]);}}
 async providers(){return (await db.query("SELECT value FROM media_runtime WHERE name='providers'")).rows[0]?.value||[];}
 async health(){
  const checks:{[key:string]:unknown}={};
  let healthy=true;try{await db.query('SELECT 1');checks.database=true;}catch{checks.database=false;healthy=false;}
  try{await queue.getJobCounts();checks.redis=true;}catch{checks.redis=false;healthy=false;}
  if(!checks.database||!checks.redis)return {status:'unhealthy',api:true,...checks,checkedAt:new Date().toISOString()};
  const runtimes=(await db.query('SELECT name,value,updated_at FROM media_runtime')).rows;
  const values=Object.fromEntries(runtimes.map(r=>[r.name,r]));
  const workerFresh=values.worker&&Date.now()-new Date(values.worker.updated_at).getTime()<30_000;
  const storageFresh=values.storage&&Date.now()-new Date(values.storage.updated_at).getTime()<420_000;
  const providers=values.providers?.value||[];
  const cache=await storage({operation:'status'});
  const pending=await queue.count(),running=await queue.getActiveCount();
  healthy=healthy&&!!workerFresh&&!!storageFresh&&values.storage.value.status==='healthy'&&providers.some((p:any)=>p.available&&p.validated);
  return {status:healthy?'healthy':'degraded',api:true,...checks,tools:values.tools?.value??null,worker:{alive:!!workerFresh,lastHeartbeat:values.worker?.updated_at??null},storage:values.storage?.value??{connected:false},storageCheckedAt:values.storage?.updated_at??null,render:{preferredProvider:providers.find((p:any)=>p.name==='intel_vaapi'&&p.available)?.name||'cpu',providers},queue:{pending,running},cache,resources:resourceSnapshot(),checkedAt:new Date().toISOString()};
 }
}
