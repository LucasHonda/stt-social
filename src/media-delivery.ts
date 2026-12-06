import {IncomingMessage,ServerResponse} from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {constants} from 'node:fs';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {pipeline} from 'node:stream/promises';
import {db} from './db';
import {mediaPath} from './paths';
import {artifactHash,publicationJobId} from './publication-artifacts';
import {EngineError} from './contracts';

type Query=(sql:string,params?:any[])=>Promise<{rows:any[]}>;
interface Options {query:Query;baseUrl?:string;cacheRoot?:string;now?:()=>number;maxConcurrent?:number}
const hash=(token:string)=>createHash('sha256').update(token).digest('hex');
const contentType=(file:string)=>/\.jpe?g$/i.test(file)?'image/jpeg':/\.(mp4|mov)$/i.test(file)?(/\.mov$/i.test(file)?'video/quicktime':'video/mp4'):undefined;
export function createMediaDelivery(options:Options){
 const query=options.query,now=options.now??Date.now;let active=0;
 function authorizedPath(publicationId:string,file:string){
  const root=path.resolve(options.cacheRoot??process.env.CACHE_ROOT??'/data/apps/stt-social/cache');
  const resolved=mediaPath(file,root),jobRoot=path.join(root,'processing',publicationJobId(publicationId)),allowed=path.join(jobRoot,'inputs')+path.sep;
  const transport=path.dirname(resolved)===path.join(jobRoot,'scratch')&&/^transport-[a-f0-9]{64}\.mp4$/.test(path.basename(resolved));
  if((!resolved.startsWith(allowed)&&!transport)||!contentType(resolved))throw new EngineError('INVALID_ARTIFACT','Delivery requires prepared publication media');
  return resolved;
 }
 return {
  async migrateDelivery(){await query(`CREATE TABLE IF NOT EXISTS media_delivery_tokens(token_id uuid PRIMARY KEY,token_hash text UNIQUE NOT NULL,publication_id text NOT NULL,file_path text NOT NULL,sha256 text NOT NULL,size bigint NOT NULL,content_type text NOT NULL,expires_at timestamptz NOT NULL,revoked boolean NOT NULL DEFAULT false,created_at timestamptz NOT NULL DEFAULT now()); CREATE INDEX IF NOT EXISTS media_delivery_expiry ON media_delivery_tokens(expires_at);`);},
  async issueDelivery(publicationId:string,artifact:{path:string;sha256:string;size:number},ttlSeconds=Number(process.env.MEDIA_DELIVERY_TTL_SECONDS??3600)){
   let base:URL;try{base=new URL(options.baseUrl??process.env.PUBLIC_BASE_URL??'');}catch{throw new EngineError('DELIVERY_UNAVAILABLE','Public HTTPS media delivery is not configured');}
   if(base.protocol!=='https:'||base.username||base.password||base.search||base.hash||base.pathname!=='/')throw new EngineError('DELIVERY_UNAVAILABLE','Public HTTPS media delivery is not configured');
   if(!Number.isInteger(ttlSeconds)||ttlSeconds<1||ttlSeconds>86400)throw new EngineError('INVALID_TTL','Delivery TTL must be between 1 and 86400 seconds');
   if(!/^[a-f0-9]{64}$/.test(artifact.sha256)||!Number.isSafeInteger(artifact.size)||artifact.size<1||artifact.size>300_000_000)throw new EngineError('INVALID_ARTIFACT','Invalid delivery artifact');
   const file=authorizedPath(publicationId,artifact.path),stat=await fs.stat(file);
   if(!stat.isFile()||stat.size!==artifact.size||await artifactHash(file)!==artifact.sha256)throw new EngineError('INVALID_ARTIFACT','Delivery integrity mismatch');
   const token=randomBytes(32).toString('base64url'),tokenId=randomUUID();
   await query('INSERT INTO media_delivery_tokens(token_id,token_hash,publication_id,file_path,sha256,size,content_type,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[tokenId,hash(token),publicationId,file,artifact.sha256,artifact.size,contentType(file),new Date(now()+ttlSeconds*1000)]);
   return {url:base.origin+'/media-delivery/'+token,tokenId};
  },
  async revokeDeliveries(publicationId:string){await query('UPDATE media_delivery_tokens SET revoked=true WHERE publication_id=$1',[publicationId]);},
  async cleanupDeliveries(){await query('UPDATE media_delivery_tokens SET revoked=true WHERE expires_at<=$1 AND revoked=false',[new Date(now())]);},
  async serveDelivery(req:IncomingMessage,res:ServerResponse):Promise<boolean>{
   const raw=req.url??'';if(!raw.startsWith('/media-delivery'))return false;
   const finish=(status:number)=>{res.writeHead(status,{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end();return true;};
   const match=/^\/media-delivery\/([A-Za-z0-9_-]{43})$/.exec(raw);if(!match)return finish(404);
   if(!['GET','HEAD'].includes(req.method??'')){res.setHeader('Allow','GET, HEAD');return finish(405);}
   if(active>=(options.maxConcurrent??4)){res.setHeader('Retry-After','5');return finish(429);}
   active++;let handle:fs.FileHandle|undefined;
   try{
    const row=(await query('SELECT * FROM media_delivery_tokens WHERE token_hash=$1 AND revoked=false AND expires_at>$2',[hash(match[1]),new Date(now())])).rows[0];
    if(!row)return finish(404);
    const file=authorizedPath(row.publication_id,row.file_path);handle=await fs.open(file,constants.O_RDONLY|(constants.O_NOFOLLOW??0));const stat=await handle.stat(),size=Number(row.size);
    if(!stat.isFile()||stat.size!==size||size<1||size>300_000_000)return finish(404);
    // Hash the opened descriptor, so replacement cannot redirect the checked stream.
    const checksum=createHash('sha256');for await(const chunk of handle.createReadStream({autoClose:false,start:0}))checksum.update(chunk);
    if(checksum.digest('hex')!==row.sha256)return finish(404);
    let start=0,end=size-1,status=200;
    const range=req.headers.range;
    if(range){
     const m=/^bytes=(\d*)-(\d*)$/.exec(range);
     if(!m||(!m[1]&&!m[2])){res.setHeader('Content-Range','bytes */'+size);return finish(416);}
     if(m[1]){start=Number(m[1]);end=m[2]?Math.min(Number(m[2]),size-1):size-1;}
     else{const suffix=Number(m[2]);start=Math.max(0,size-suffix);if(suffix===0)start=size;}
     if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=size||end<start){res.setHeader('Content-Range','bytes */'+size);return finish(416);}status=206;
    }
    res.setHeader('Content-Type',contentType(file)!);res.setHeader('Content-Length',end-start+1);res.setHeader('Accept-Ranges','bytes');res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
    if(status===206)res.setHeader('Content-Range',`bytes ${start}-${end}/${size}`);
    console.log(JSON.stringify({event:'media_delivery_access',tokenId:row.token_id,publicationId:row.publication_id,method:req.method,status,bytes:end-start+1}));
    res.writeHead(status);if(req.method==='HEAD'){res.end();return true;}
    const stream=handle.createReadStream({start,end,autoClose:false});const timer=setTimeout(()=>stream.destroy(new Error('Delivery timeout')),120000);timer.unref();
    try{await pipeline(stream,res);}finally{clearTimeout(timer);}return true;
   }catch{if(!res.headersSent)finish(404);else res.destroy();return true;}finally{await handle?.close().catch(()=>{});active--;}
  }
 };
}
const delivery=createMediaDelivery({query:(sql,params)=>db.query(sql,params)});
export const {migrateDelivery,issueDelivery,revokeDeliveries,cleanupDeliveries,serveDelivery}=delivery;
