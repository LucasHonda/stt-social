import {Queue} from 'bullmq';
import {connection} from './queue';
import {db} from './db';
export const publicationQueue=new Queue('stt-social-publication',{prefix:process.env.PUBLICATION_QUEUE_PREFIX||'bull',connection:{...connection,maxRetriesPerRequest:1,enableOfflineQueue:false},defaultJobOptions:{attempts:1,removeOnComplete:{age:86400,count:1000},removeOnFail:{age:604800,count:1000}}});
publicationQueue.on('error',()=>console.error(JSON.stringify({event:'publication_queue_unavailable'})));
export async function enqueuePublication(row:any){
 const jobId=row.publication_id+'-'+row.generation;
 const old=await publicationQueue.getJob(jobId);
 if(old){const s=await old.getState();if(!['completed','failed'].includes(s))return;await old.remove();}
 const at=Math.max(new Date(row.scheduled_at).getTime(),row.next_attempt_at?new Date(row.next_attempt_at).getTime():0);
 await publicationQueue.add('publication',{id:row.publication_id,generation:row.generation},{jobId,delay:Math.max(0,at-Date.now())});
}
export async function reconcilePublicationQueue(){
 const rows=(await db.query(`SELECT j.* FROM publication_jobs j JOIN publication_plans p ON p.id=j.publication_id WHERE j.status IN('QUEUED','RUNNING') AND p.status NOT IN('PUBLICATION_UNKNOWN','FAILED','CANCELLED','REJECTED','TEST_COMPLETED') AND (p.status<>'PUBLISHED' OR COALESCE((p.result->>'cleanupCompleted')::boolean,false)=false) ORDER BY GREATEST(j.scheduled_at,COALESCE(j.next_attempt_at,j.scheduled_at)),j.publication_id LIMIT 100`)).rows;
 for(const row of rows)await enqueuePublication(row);
}
