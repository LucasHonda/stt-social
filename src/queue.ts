import { Queue } from 'bullmq';
export const connection={host:process.env.REDIS_HOST||'redis',port:6379,password:process.env.REDIS_PASSWORD,maxRetriesPerRequest:null};
export const queue=new Queue('stt-social-media',{connection:{...connection,maxRetriesPerRequest:1,enableOfflineQueue:false},defaultJobOptions:{attempts:3,backoff:{type:'exponential',delay:5000},removeOnComplete:{age:604800,count:1000},removeOnFail:{age:2592000,count:1000}}});
queue.on('error',()=>console.error(JSON.stringify({event:'queue_connection_unavailable'})));
export async function ensureQueued(row:any){
 if(['COMPLETED','CANCELLED','FAILED'].includes(row.status))return;
 const existing=await queue.getJob(row.id);
 if(existing){const status=await existing.getState();if(!['failed','completed'].includes(status))return;await existing.remove();}
 await queue.add('media.'+row.request.type,{id:row.id},{jobId:row.id,priority:row.request.priority});
}
