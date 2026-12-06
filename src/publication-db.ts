import {db} from './db';
export async function migratePublications(){
 const c=await db.connect();try{await c.query('BEGIN');await c.query('SELECT pg_advisory_xact_lock(88122026)');await c.query(`
 CREATE TABLE IF NOT EXISTS publication_settings(id text PRIMARY KEY,value jsonb NOT NULL,updated_at timestamptz NOT NULL DEFAULT now());
 INSERT INTO publication_settings(id,value)VALUES('global','{"mode":"TEST","enabled":false}')ON CONFLICT DO NOTHING;
 CREATE TABLE IF NOT EXISTS publication_plans(id uuid PRIMARY KEY,idempotency_key text UNIQUE NOT NULL,initial_hash text NOT NULL,plan jsonb NOT NULL,original jsonb NOT NULL,plan_hash text NOT NULL,version int NOT NULL DEFAULT 1,status text NOT NULL DEFAULT 'DRAFT',created_by text NOT NULL,correlation_id text NOT NULL,error jsonb,result jsonb,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now());
 CREATE TABLE IF NOT EXISTS publication_plan_versions(publication_id uuid REFERENCES publication_plans(id),version int NOT NULL,plan jsonb NOT NULL,plan_hash text NOT NULL,actor text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(publication_id,version));
 CREATE TABLE IF NOT EXISTS publication_media(publication_id uuid REFERENCES publication_plans(id),version int NOT NULL,position int NOT NULL,remote_path text NOT NULL,sha256 text,size_bytes bigint,role text NOT NULL,PRIMARY KEY(publication_id,version,role,position));
 ALTER TABLE publication_media ADD COLUMN IF NOT EXISTS source_sha256 text;
 ALTER TABLE publication_media ADD COLUMN IF NOT EXISTS transport jsonb;
 CREATE TABLE IF NOT EXISTS publication_approvals(id bigserial PRIMARY KEY,publication_id uuid REFERENCES publication_plans(id),version int NOT NULL,plan_hash text NOT NULL,decision text NOT NULL,mode text NOT NULL,actor text NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
 CREATE TABLE IF NOT EXISTS publication_jobs(publication_id uuid PRIMARY KEY REFERENCES publication_plans(id),generation int NOT NULL DEFAULT 1,scheduled_at timestamptz NOT NULL DEFAULT now(),timezone text NOT NULL,mode text NOT NULL,status text NOT NULL DEFAULT 'QUEUED',attempts int NOT NULL DEFAULT 0,next_attempt_at timestamptz,updated_at timestamptz NOT NULL DEFAULT now());
 CREATE TABLE IF NOT EXISTS publication_attempts(id uuid PRIMARY KEY,publication_id uuid REFERENCES publication_plans(id),operation text NOT NULL,state text NOT NULL,remote_id text,error jsonb,created_at timestamptz NOT NULL DEFAULT now(),completed_at timestamptz);
 CREATE UNIQUE INDEX IF NOT EXISTS publication_once ON publication_attempts(publication_id)WHERE operation='media_publish';
 CREATE TABLE IF NOT EXISTS publication_remote_containers(publication_id uuid REFERENCES publication_plans(id),slot text NOT NULL,container_id text NOT NULL,status text NOT NULL DEFAULT 'IN_PROGRESS',created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(publication_id,slot));
 CREATE TABLE IF NOT EXISTS published_content(publication_id uuid PRIMARY KEY REFERENCES publication_plans(id),account_id text NOT NULL,remote_media_id text UNIQUE NOT NULL,permalink text,published_at timestamptz NOT NULL,details jsonb NOT NULL);
 CREATE TABLE IF NOT EXISTS publication_insights(id bigserial PRIMARY KEY,publication_id uuid REFERENCES publication_plans(id),snapshot jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
 CREATE TABLE IF NOT EXISTS publication_audit_logs(id bigserial PRIMARY KEY,publication_id uuid REFERENCES publication_plans(id),event text NOT NULL,actor text NOT NULL,details jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
 CREATE INDEX IF NOT EXISTS publication_plans_created ON publication_plans(created_at DESC);
 CREATE INDEX IF NOT EXISTS publication_audit_plan ON publication_audit_logs(publication_id,id);
 `);await c.query('COMMIT');}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}
export async function audit(id:string|null,event:string,details:Record<string,unknown>={},actor='internal-operator'){
 // Only caller-selected facts are persisted: never raw Meta errors, URLs or credentials.
 await db.query('INSERT INTO publication_audit_logs(publication_id,event,actor,details)VALUES($1,$2,$3,$4)',[id,event,actor,details]);
}
export async function publishingSettings(){return (await db.query("SELECT value FROM publication_settings WHERE id='global'")).rows[0].value as {mode:'TEST'|'SUPERVISED';enabled:boolean};}
