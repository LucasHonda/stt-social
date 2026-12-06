import { Worker, UnrecoverableError } from 'bullmq';
import { connection, queue,ensureQueued } from './queue';
import { db, migrate, runtime, log } from './db';
import { executeJob } from './pipeline';
import { EngineError } from './contracts';
import { getProviders } from './providers';
import { storage } from './storage';
import { resourceSnapshot } from './resources';
import { runProcess } from './process';
const controllers=new Map<string,AbortController>();
let stopping=false;
async function main(){
 await migrate();await queue.waitUntilReady();await queue.setGlobalConcurrency(1);
 await runtime('providers',await getProviders());
 await runtime('tools',{ffmpeg:(await runProcess('ffmpeg',['-version'])).stdout.split('\n')[0],ffprobe:(await runProcess('ffprobe',['-version'])).stdout.split('\n')[0]});
 const worker=new Worker('stt-social-media',async job=>{
  const controller=new AbortController();controllers.set(job.id!,controller);
  let checking=false;
  const poll=setInterval(async()=>{if(checking)return;checking=true;try{const row=(await db.query('SELECT cancel_requested FROM media_jobs WHERE id=$1',[job.id])).rows[0];if(row?.cancel_requested)controller.abort();}catch{console.error(JSON.stringify({event:'cancel_poll_unavailable',jobId:job.id}));}finally{checking=false;}},500);poll.unref();
  try{return await executeJob(job,controller.signal);}
  catch(error){
   const e=error instanceof EngineError?error:new EngineError('PROCESSING_ERROR',(error as Error).message);
   const status=e.code==='CANCELLED'&&!stopping?'CANCELLED':stopping?'QUEUED':e.recoverable&&job.attemptsMade<2?'QUEUED':'FAILED';
   await db.query('UPDATE media_jobs SET status=$2,step=$2,error=$3,completed_at=CASE WHEN $2 IN (\'FAILED\',\'CANCELLED\')THEN now() ELSE NULL END WHERE id=$1',[job.id,status,{code:e.code,message:e.message,recoverable:e.recoverable}]);
   if(stopping)await db.query('UPDATE media_jobs SET attempts=GREATEST(attempts-1,0),attempts_since_retry=GREATEST(attempts_since_retry-1,0) WHERE id=$1',[job.id]);
   await log(job.id!,{state:status,error:{code:e.code,message:e.message,recoverable:e.recoverable}});
   if(stopping)throw new Error('Worker stopping; recover via stalled job');
   if(!e.recoverable)throw new UnrecoverableError(e.code+': '+e.message);
   throw e;
  }finally{clearInterval(poll);controllers.delete(job.id!);}
 },{connection,concurrency:1,lockDuration:30_000,stalledInterval:15_000,maxStalledCount:3});
 worker.on('error',e=>console.error(JSON.stringify({event:'worker_error',message:e.message})));
 worker.on('failed',job=>{if(job)console.log(JSON.stringify({event:'job_attempt_failed',jobId:job.id,attempts:job.attemptsMade}));});
 const heartbeat=setInterval(()=>void runtime('worker',{pid:process.pid,active:[...controllers.keys()],resources:resourceSnapshot()}).catch(()=>{}),5000);heartbeat.unref();
 const health=async()=>{try{await runtime('storage',await storage({operation:'health'}));}catch{await runtime('storage',{status:'unhealthy',connected:false}).catch(()=>{});}};
 void health();const healthTimer=setInterval(()=>void health(),300_000);healthTimer.unref();
 const providerTimer=setInterval(()=>void getProviders().then(value=>runtime('providers',value)).catch(()=>{}),60_000);providerTimer.unref();
 // DB is authoritative for submissions that were committed while Redis was unavailable.
 let reconciling=false;
 const reconcile=async()=>{if(reconciling||stopping)return;reconciling=true;try{for(const row of (await db.query("SELECT * FROM media_jobs WHERE status NOT IN ('COMPLETED','CANCELLED','FAILED')")).rows)await ensureQueued(row);}catch{console.error(JSON.stringify({event:'queue_reconcile_unavailable'}));}finally{reconciling=false;}};
 await reconcile();const reconciliation=setInterval(()=>void reconcile(),15_000);reconciliation.unref();
 async function stop(){if(stopping)return;stopping=true;clearInterval(reconciliation);clearInterval(heartbeat);clearInterval(healthTimer);clearInterval(providerTimer);for(const controller of controllers.values())controller.abort();await worker.close();await queue.close();await db.end();process.exit(0);}
 process.on('SIGTERM',()=>void stop());process.on('SIGINT',()=>void stop());
 console.log(JSON.stringify({event:'worker_ready',concurrency:1}));
}
main().catch(e=>{console.error(JSON.stringify({event:'worker_fatal',message:e.message}));process.exit(1);});
