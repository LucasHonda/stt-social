import { promises as fs } from 'node:fs';
import { storageBase } from './storage';
import { createHash } from 'node:crypto';
import { db } from './db';
export interface InstagramCircuitStore { read(key:string):Promise<{failures:number;openUntil:number}>; fail(key:string):Promise<void>; reset(key:string):Promise<void>; }
export const instagramCircuitStore:InstagramCircuitStore={
 async read(key){const row=(await db.query('SELECT value FROM media_runtime WHERE name=$1',[key])).rows[0];return row?.value||{failures:0,openUntil:0};},
 async fail(key){await db.query(`INSERT INTO media_runtime(name,value)VALUES($1,'{"failures":1,"openUntil":0}') ON CONFLICT(name) DO UPDATE SET value=jsonb_build_object('failures',(media_runtime.value->>'failures')::int+1,'openUntil',CASE WHEN (media_runtime.value->>'failures')::int+1>=5 THEN extract(epoch from now())*1000+60000 ELSE 0 END),updated_at=now()`,[key]);},
 async reset(key){await db.query('DELETE FROM media_runtime WHERE name=$1',[key]);}
};
export const INSTAGRAM_SCOPES=['instagram_business_basic','instagram_business_content_publish','instagram_business_manage_insights'];
// Unified Login (Facebook Login for Business + SUAT): Meta no longer offers Instagram Login to new apps.
// Scopes come from the dashboard configuration (config_id); insights is optional.
export const UNIFIED_SCOPES=['instagram_basic','instagram_content_publish'];
export const PUBLISH_SCOPES=['instagram_business_content_publish','instagram_content_publish'];
export type InstagramLogin='instagram'|'unified';
export const requiredScopes=(login:InstagramLogin)=>login==='unified'?UNIFIED_SCOPES:INSTAGRAM_SCOPES;
export const canPublish=(permissions:unknown)=>Array.isArray(permissions)&&PUBLISH_SCOPES.some(s=>permissions.includes(s));
export interface InstagramConfig { appId:string;appSecret:string;redirectUri:string;apiVersion:string;login?:InstagramLogin;configId?:string; }
export async function instagramConfig():Promise<InstagramConfig>{
 let value:InstagramConfig;try{value=JSON.parse(await fs.readFile(process.env.INSTAGRAM_CONFIG_FILE||storageBase+'/config/instagram.json','utf8'));}catch{throw new Error('Instagram configuration unavailable');}
 if(!/^\d+$/.test(value.appId)||!value.appSecret||!/^https:\/\//.test(value.redirectUri)||value.apiVersion!=='v26.0')throw new Error('Invalid Instagram configuration (requires HTTPS callback and verified v26.0)');
 if(value.login===undefined)value.login='instagram';
 if(!['instagram','unified'].includes(value.login)||(value.login==='unified'&&!/^\d+$/.test(value.configId||'')))throw new Error('Invalid Instagram configuration (unified login requires numeric configId)');
 return value;
}
export class InstagramError extends Error {
 constructor(public code:string,public recoverable=false,public retryAfter:number|null=null,public ambiguous=false){super('Instagram request failed: '+code);this.name='InstagramError';}
}
export function retryAfterSeconds(value:string|null,now=Date.now()):number|null{
 if(!value)return null;const n=Number(value);const seconds=Number.isFinite(n)?n:(Date.parse(value)-now)/1000;
 return Number.isFinite(seconds)&&seconds>0?Math.ceil(seconds):null;
}
export type InstagramProfile={id:string;user_id?:string;username:string;name?:string;account_type?:string;profile_picture_url?:string};
export type ContainerParams={media_type?:'REELS'|'CAROUSEL'|'VIDEO'|'IMAGE';image_url?:string;video_url?:string;cover_url?:string;caption?:string;children?:string|string[];is_carousel_item?:boolean;share_to_feed?:boolean;upload_type?:'resumable';alt_text?:string;thumb_offset?:number};
export interface SocialProvider {name:string;getCapabilities():Promise<Record<string,unknown>>;getProfile(id:string):Promise<InstagramProfile>;}
export class InstagramProvider implements SocialProvider {
 readonly name='instagram';
 constructor(private token:string,private fetcher:typeof fetch=fetch,private version='v26.0',private circuit:InstagramCircuitStore=instagramCircuitStore,readonly login:InstagramLogin='instagram'){}
 get host(){return this.login==='unified'?'https://graph.facebook.com':'https://graph.instagram.com';}
 async request(path:string,method='GET',params:Record<string,unknown>={}):Promise<any>{
  const url=new URL(`${this.host}/${this.version}/${path}`),body=new URLSearchParams();
  for(const [key,value] of Object.entries(params))if(value!==undefined)(method==='GET'?url.searchParams:body).set(key,Array.isArray(value)?value.join(','):String(value));
  const circuitKey='instagram-circuit:'+createHash('sha256').update(this.token).digest('hex');
  for(let attempt=0;;attempt++){
   const state=await this.circuit.read(circuitKey);if(state.openUntil>Date.now())throw new InstagramError('CIRCUIT_OPEN',true,Math.ceil((state.openUntil-Date.now())/1000));
   let response:Response;
   try{response=await this.fetcher(url,{method,headers:{Authorization:`Bearer ${this.token}`},body:method==='GET'?undefined:body,signal:AbortSignal.timeout(60000),redirect:'error'});}catch{
    if(method==='GET')await this.circuit.fail(circuitKey);
    if(method==='GET'&&attempt<2){await new Promise(r=>setTimeout(r,250*(attempt+1)+Math.random()*250));continue;}
    throw new InstagramError('TRANSPORT',true,null,method==='POST'&&path.endsWith('/media_publish'));
   }
   let result:any;try{result=await response.json();}catch{throw new InstagramError('INVALID_RESPONSE',true,null,method==='POST'&&path.endsWith('/media_publish'));}
   if(response.ok&&!result.error){if(method==='GET')await this.circuit.reset(circuitKey);return result;}
   const code=Number(result.error?.code),retryAfter=retryAfterSeconds(response.headers.get('retry-after'));
   const recoverable=response.status===429||response.status>=500||[4,17,32,613].includes(code)||result.error?.is_transient===true;
   if(method==='GET'&&recoverable)await this.circuit.fail(circuitKey);
   if(method==='GET'&&recoverable&&attempt<2&&(retryAfter===null||retryAfter<=30)){await new Promise(r=>setTimeout(r,retryAfter?retryAfter*1000:250*2**attempt+Math.random()*250));continue;}
   throw new InstagramError(code===190?'TOKEN_INVALID':code===10||code===200?'PERMISSION_DENIED':response.status===429?'RATE_LIMIT':Number.isFinite(code)?'META_'+code:'HTTP_'+response.status,recoverable,retryAfter,method==='POST'&&path.endsWith('/media_publish')&&response.status>=500);
  }
 }
 async getCapabilities(){return {photos:true,reels:true,carousels:true,insights:true,resumableUpload:false,login:this.login,apiVersion:this.version};}
 // The IG User node on graph.facebook.com has no account_type: it only exists for professional accounts.
 async getProfile(id:string):Promise<InstagramProfile>{const r=await this.request(id,'GET',{fields:this.login==='unified'?'id,username,name,profile_picture_url':'user_id,username,name,account_type,profile_picture_url'});const p=r.data?.[0]||r;return {...p,id:String(p.user_id||p.id||id)};}
 async assignedAccounts():Promise<{id:string;username?:string}[]>{if(this.login!=='unified')throw new InstagramError('CAPABILITY_UNSUPPORTED');const r=await this.request('me/assigned_instagram_accounts','GET',{fields:'id,username'});return (Array.isArray(r.data)?r.data:[]).map((a:any)=>({id:String(a.id),username:a.username}));}
 async getPermissions(_id:string):Promise<string[]>{throw new InstagramError('CAPABILITY_UNSUPPORTED');}
 async getLimits(id:string){return this.request(`${id}/content_publishing_limit`, 'GET',{fields:'quota_usage,config'});}
 async createContainer(id:string,params:ContainerParams):Promise<{id:string;uri?:string}>{if(params.upload_type)throw new InstagramError('RESUMABLE_REQUIRES_FACEBOOK_LOGIN');const {media_type,...rest}=params;return this.request(`${id}/media`,'POST',{...rest,...(media_type&&media_type!=='IMAGE'?{media_type}:{})});}
 async uploadVideo(_containerId:string,_localPath:string):Promise<void>{throw new InstagramError('RESUMABLE_REQUIRES_FACEBOOK_LOGIN');}
 async containerStatus(id:string){return this.request(id,'GET',{fields:'id,status_code,status'});}
 async publish(id:string,containerId:string):Promise<{id:string}>{
  const result=await this.request(`${id}/media_publish`,'POST',{creation_id:containerId});
  if(typeof result.id!=='string'||!result.id)throw new InstagramError('PUBLISH_RESULT_MISSING',false,null,true);
  return {id:result.id};
 }
 async getMedia(id:string){return this.request(id,'GET',{fields:'id,caption,media_type,media_product_type,permalink,timestamp,username'});}
 async listMedia(id:string,after?:string){const r=await this.request(`${id}/media`,'GET',{fields:'id,caption,media_type,media_product_type,permalink,timestamp',limit:25,after});return {data:r.data||[],after:r.paging?.cursors?.after||null};}
 async getInsights(id:string,type?:string){
  const metrics:Record<string,number|null>={views:null,reach:null,likes:null,comments:null,shares:null,saved:null};
  if(type==='REEL'||type==='REELS'){metrics.ig_reels_avg_watch_time=null;metrics.ig_reels_video_view_total_time=null;metrics.reels_skip_rate=null;}
  for(const metric of Object.keys(metrics))try{const r=await this.request(`${id}/insights`,'GET',{metric});const n=r.data?.[0]?.values?.[0]?.value??r.data?.[0]?.total_value?.value;if(typeof n==='number')metrics[metric]=n;}catch(e){if(!(e instanceof InstagramError)||!['META_100','PERMISSION_DENIED'].includes(e.code))throw e;}
  return metrics;
 }
 async revoke(_id:string):Promise<never>{throw new InstagramError('CAPABILITY_UNSUPPORTED');}
}



