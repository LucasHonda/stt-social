import { Pool } from 'pg';
import { JobStatus } from './contracts';
export const db=new Pool({connectionString:process.env.DATABASE_URL,max:5,connectionTimeoutMillis:5000});
db.on('error',()=>console.error(JSON.stringify({event:'database_connection_unavailable'})));
export async function migrate(){
 const client=await db.connect();
 try{
 await client.query('BEGIN');await client.query('SELECT pg_advisory_xact_lock(88112026)');
 await client.query(`CREATE TABLE IF NOT EXISTS media_jobs (
 id uuid PRIMARY KEY,idempotency_key text UNIQUE NOT NULL,payload_hash text NOT NULL,request jsonb NOT NULL,
 output_prefix text UNIQUE NOT NULL,status text NOT NULL DEFAULT 'QUEUED',step text NOT NULL DEFAULT 'QUEUED',progress real,
 correlation_id text NOT NULL,attempts int NOT NULL DEFAULT 0,cancel_requested boolean NOT NULL DEFAULT false,maintenance boolean NOT NULL DEFAULT false,
 requested_provider text,used_provider text,error jsonb,result jsonb,resources jsonb,
 created_at timestamptz NOT NULL DEFAULT now(),started_at timestamptz,completed_at timestamptz);
 ALTER TABLE media_jobs ADD COLUMN IF NOT EXISTS maintenance boolean NOT NULL DEFAULT false;
 ALTER TABLE media_jobs ADD COLUMN IF NOT EXISTS attempts_since_retry int NOT NULL DEFAULT 0;
 CREATE INDEX IF NOT EXISTS media_jobs_created ON media_jobs(created_at DESC);
 CREATE TABLE IF NOT EXISTS media_job_logs(id bigserial PRIMARY KEY,job_id uuid REFERENCES media_jobs(id),event jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
 CREATE TABLE IF NOT EXISTS media_runtime(name text PRIMARY KEY,value jsonb NOT NULL,updated_at timestamptz NOT NULL DEFAULT now());`);
 await client.query('COMMIT');
 }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}
export async function state(id:string,status:JobStatus,extra:Record<string,unknown>={}){
 await db.query('UPDATE media_jobs SET status=$2,step=$2 WHERE id=$1',[id,status]);await log(id,{state:status,...extra});
}
export async function log(id:string,event:Record<string,unknown>){
 await db.query('INSERT INTO media_job_logs(job_id,event)VALUES($1,$2)',[id,event]);
 console.log(JSON.stringify({time:new Date().toISOString(),jobId:id,...event}));
}
export async function runtime(name:string,value:unknown){await db.query('INSERT INTO media_runtime(name,value)VALUES($1,$2)ON CONFLICT(name)DO UPDATE SET value=$2,updated_at=now()',[name,JSON.stringify(value)]);}
