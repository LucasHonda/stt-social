import {Worker} from 'bullmq';
import {db,migrate,runtime} from './db';
import {connection} from './queue';
import {migratePublications} from './publication-db';
import {migrateSocialAccounts,refreshAccount,listAccounts} from './social-accounts';
import {migrateDelivery,cleanupDeliveries} from './media-delivery';
import {publicationQueue,reconcilePublicationQueue} from './publication-queue';
import {runPublication,cleanupUnknownPublications} from './publication-pipeline';
async function main(){
 await migrate();await migrateSocialAccounts();await migratePublications();await migrateDelivery();await publicationQueue.setGlobalConcurrency(1);await reconcilePublicationQueue();
 const worker=new Worker('stt-social-publication',job=>runPublication(job.data.id,job.data.generation),{prefix:process.env.PUBLICATION_QUEUE_PREFIX||'bull',connection,concurrency:1,lockDuration:60000,stalledInterval:30000,maxStalledCount:2});
 worker.on('error',()=>console.error(JSON.stringify({event:'publication_worker_unavailable'})));
 const guarded=(f:()=>Promise<unknown>)=>()=>void f().catch(()=>console.error(JSON.stringify({event:'publication_maintenance_unavailable'})));
 const heartbeat=setInterval(guarded(()=>runtime('publication-worker',{lastSeen:new Date().toISOString(),concurrency:1})),5000);
 const reconcile=setInterval(guarded(reconcilePublicationQueue),15000),cleanup=setInterval(guarded(async()=>{await cleanupDeliveries();await cleanupUnknownPublications();}),60000);
 const refresh=setInterval(guarded(async()=>{for(const a of await listAccounts()){if(a.status==='CONNECTED'&&a.token_expires_at&&new Date(a.token_expires_at).getTime()-Date.now()<7*86400_000)await refreshAccount(a.id).catch(()=>{});}}),3600_000);
 let closing=false;const stop=async()=>{if(closing)return;closing=true;[heartbeat,reconcile,cleanup,refresh].forEach(clearInterval);await worker.close();await publicationQueue.close();await db.end();process.exit(0);};
 process.on('SIGTERM',()=>void stop());process.on('SIGINT',()=>void stop());console.log(JSON.stringify({event:'publication_worker_ready',concurrency:1}));
}
main().catch(()=>{console.error(JSON.stringify({event:'publication_start_failed'}));process.exit(1);});
