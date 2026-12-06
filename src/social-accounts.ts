import { createHash,randomBytes } from 'node:crypto';
import { db } from './db';
import { InstagramProvider,InstagramError,instagramConfig,instagramCircuitStore,INSTAGRAM_SCOPES,requiredScopes,InstagramLogin,InstagramConfig } from './instagram';
import { encryptionKey,encryptToken,decryptToken } from './social-crypto';
import { audit } from './publication-db';
const safeColumns='id,provider,external_id,username,display_name,account_type,profile_picture_url,permissions,status,authorized_at,token_expires_at,last_validated_at,publishing_enabled,settings,created_at,connection_generation';
export async function migrateSocialAccounts(){
 const c=await db.connect();try{await c.query('BEGIN');await c.query('SELECT pg_advisory_xact_lock(88112027)');await c.query(`CREATE TABLE IF NOT EXISTS social_accounts (
 id text PRIMARY KEY,provider text NOT NULL DEFAULT 'instagram',external_id text NOT NULL,username text NOT NULL,display_name text,account_type text,profile_picture_url text,
 permissions jsonb NOT NULL DEFAULT '[]',status text NOT NULL,authorized_at timestamptz NOT NULL DEFAULT now(),token_expires_at timestamptz,token_issued_at timestamptz NOT NULL DEFAULT now(),last_validated_at timestamptz,
 token_ciphertext text,publishing_enabled boolean NOT NULL DEFAULT false,settings jsonb NOT NULL DEFAULT '{}',created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(provider,external_id));
 ALTER TABLE social_accounts ADD COLUMN IF NOT EXISTS connection_generation bigint NOT NULL DEFAULT 1;
 CREATE TABLE IF NOT EXISTS social_oauth_states (state_hash text PRIMARY KEY,expires_at timestamptz NOT NULL,created_at timestamptz NOT NULL DEFAULT now());`);await c.query('COMMIT');}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}
export async function listAccounts(limit=100,offset=0){return (await db.query(`SELECT ${safeColumns} FROM social_accounts ORDER BY created_at DESC LIMIT $1 OFFSET $2`,[Math.max(1,Math.min(200,limit)),Math.max(0,offset)])).rows.map(a=>({...a,permissionsVerification:{source:'OAUTH_EXCHANGE',grantedAt:a.authorized_at,liveVerified:false}}));}
export async function getAccount(id:string){const a=(await db.query(`SELECT ${safeColumns} FROM social_accounts WHERE id=$1`,[id])).rows[0];if(!a)throw new InstagramError('ACCOUNT_NOT_FOUND');return {...a,permissionsVerification:{source:'OAUTH_EXCHANGE',grantedAt:a.authorized_at,liveVerified:false}};}
export async function accountPermissions(id:string){const a=await getAccount(id);return {permissions:a.permissions,...a.permissionsVerification};}
const loginOf=(settings:any):InstagramLogin=>settings?.login==='unified'?'unified':'instagram';
async function tokenSnapshot(id:string){
 const a=(await db.query('SELECT id,token_ciphertext,token_expires_at,status,connection_generation,settings FROM social_accounts WHERE id=$1',[id])).rows[0];
 if(!a?.token_ciphertext||['DISCONNECTED','REVOKED','REAUTHORIZATION_REQUIRED'].includes(a.status))throw new InstagramError('ACCOUNT_UNAVAILABLE');
 // Unified Login system-user tokens may never expire (NULL); Instagram Login tokens always carry an expiry.
 const neverExpires=loginOf(a.settings)==='unified'&&!a.token_expires_at;
 if(!neverExpires&&(!a.token_expires_at||new Date(a.token_expires_at).getTime()<=Date.now())){
  const changed=await db.query("UPDATE social_accounts SET status='EXPIRED',publishing_enabled=false WHERE id=$1 AND connection_generation=$2 AND token_ciphertext=$3 AND status NOT IN('DISCONNECTED','REVOKED')",[id,a.connection_generation,a.token_ciphertext]);
  if(!changed.rowCount)throw new InstagramError('ACCOUNT_STATE_CHANGED');throw new InstagramError('TOKEN_EXPIRED');
 }
 return {...a,login:loginOf(a.settings),token:decryptToken(a.token_ciphertext,id,await encryptionKey())};
}
export async function accountToken(id:string){return (await tokenSnapshot(id)).token;}
export async function accountProvider(id:string){const s=await tokenSnapshot(id);return new InstagramProvider(s.token,fetch,'v26.0',instagramCircuitStore,s.login);}
const hashState=(s:string)=>createHash('sha256').update(s).digest('hex');
export async function connectInstagram(){
 const config=await instagramConfig();await encryptionKey();const state=randomBytes(32).toString('base64url');const expiresAt=new Date(Date.now()+600000).toISOString();
 await db.query('DELETE FROM social_oauth_states WHERE expires_at<now()');await db.query('INSERT INTO social_oauth_states(state_hash,expires_at)VALUES($1,$2)',[hashState(state),expiresAt]);
 await audit(null,'instagram_oauth_started',{expiresAt,login:config.login});
 // Unified Login: the dashboard configuration (config_id) replaces scope, which must not be sent.
 const url=config.login==='unified'?new URL(`https://www.facebook.com/${config.apiVersion}/dialog/oauth`):new URL('https://www.instagram.com/oauth/authorize');
 const params:Record<string,string>=config.login==='unified'?{client_id:config.appId,config_id:config.configId!,redirect_uri:config.redirectUri,response_type:'code',override_default_response_type:'true',state}:{client_id:config.appId,redirect_uri:config.redirectUri,response_type:'code',scope:INSTAGRAM_SCOPES.join(','),state,enable_fb_login:'false',force_reauth:'true'};
 for(const [k,v] of Object.entries(params))url.searchParams.set(k,v);
 const scopes=requiredScopes(config.login!);return {authorizationUrl:url.toString(),expiresAt,scopes};
}
// Deliberately omit provider messages/URLs from errors: either may contain credentials.
async function oauthRequest(url:URL,body?:URLSearchParams){
 let r:Response;try{r=await fetch(url,{method:body?'POST':'GET',body,signal:AbortSignal.timeout(30000),redirect:'error'});}catch{throw new InstagramError('OAUTH_TRANSPORT',true);}
 let data:any;try{data=await r.json();}catch{throw new InstagramError('OAUTH_RESPONSE');}
 if(!r.ok||data.error||data.error_type)throw new InstagramError('OAUTH_REJECTED');return data;
}
function tokenPayload(data:any){const p=data.data?.[0]||data;if(typeof p.access_token!=='string'||!p.access_token)throw new InstagramError('OAUTH_TOKEN_MISSING');return p;}
function expiry(p:any){if(!Number.isFinite(p.expires_in)||p.expires_in<=0)throw new InstagramError('OAUTH_EXPIRY_MISSING');return new Date(Date.now()+p.expires_in*1000).toISOString();}
export async function oauthCallback(query:Record<string,unknown>){try{return await oauthCallbackImpl(query);}catch(e){await audit(null,'instagram_oauth_rejected',{code:e instanceof InstagramError?e.code:'INTERNAL_ERROR'});throw e;}}
type Grant={token:string;expiresAt:string|null;permissions:string[];profile:{id:string;username:string;name?:string;account_type?:string;profile_picture_url?:string}};
async function instagramLoginGrant(config:InstagramConfig,code:string):Promise<Grant>{
 const form=new URLSearchParams({client_id:config.appId,client_secret:config.appSecret,redirect_uri:config.redirectUri,grant_type:'authorization_code',code});
 const short=tokenPayload(await oauthRequest(new URL('https://api.instagram.com/oauth/access_token'),form));
 const permissions=Array.isArray(short.permissions)?short.permissions:typeof short.permissions==='string'?short.permissions.split(','):[];
 if(!INSTAGRAM_SCOPES.every(s=>permissions.includes(s)))throw new InstagramError('INSUFFICIENT_PERMISSIONS');
 const exchange=new URL('https://graph.instagram.com/access_token');exchange.search=new URLSearchParams({grant_type:'ig_exchange_token',client_secret:config.appSecret,access_token:short.access_token}).toString();
 const long=tokenPayload(await oauthRequest(exchange)),expiresAt=expiry(long),profile=await new InstagramProvider(long.access_token).getProfile('me');
 if(!profile.id||!profile.username||!['BUSINESS','MEDIA_CREATOR'].includes((profile.account_type||'').toUpperCase()))throw new InstagramError('PROFESSIONAL_ACCOUNT_REQUIRED');
 return {token:long.access_token,expiresAt,permissions,profile};
}
async function unifiedLoginGrant(config:InstagramConfig,code:string):Promise<Grant>{
 const graph=`https://graph.facebook.com/${config.apiVersion}`;
 const exchange=new URL(graph+'/oauth/access_token');exchange.search=new URLSearchParams({client_id:config.appId,client_secret:config.appSecret,redirect_uri:config.redirectUri,code}).toString();
 const token=tokenPayload(await oauthRequest(exchange)).access_token;
 // debug_token reports the scopes actually granted and the real expiry (0 = never) for any token type.
 const inspect=new URL(graph+'/debug_token');inspect.search=new URLSearchParams({input_token:token,access_token:`${config.appId}|${config.appSecret}`}).toString();
 const info=(await oauthRequest(inspect)).data;
 if(!info?.is_valid||String(info.app_id)!==config.appId)throw new InstagramError('OAUTH_TOKEN_INVALID');
 const permissions:string[]=Array.isArray(info.scopes)?info.scopes:[];
 if(!requiredScopes('unified').every(s=>permissions.includes(s)))throw new InstagramError('INSUFFICIENT_PERMISSIONS');
 const expiresAt=Number.isFinite(info.expires_at)&&info.expires_at>0?new Date(info.expires_at*1000).toISOString():null;
 const provider=new InstagramProvider(token,fetch,config.apiVersion,instagramCircuitStore,'unified'),assigned=await provider.assignedAccounts();
 if(assigned.length!==1)throw new InstagramError(assigned.length?'ACCOUNT_SELECTION_REQUIRED':'NO_INSTAGRAM_ACCOUNT_ASSIGNED');
 const profile=await provider.getProfile(assigned[0].id);
 if(!profile.id||!profile.username)throw new InstagramError('PROFESSIONAL_ACCOUNT_REQUIRED');
 return {token,expiresAt,permissions,profile:{...profile,account_type:'PROFESSIONAL'}};
}
async function oauthCallbackImpl(query:Record<string,unknown>){
 if(typeof query.state!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(query.state))throw new InstagramError('OAUTH_STATE_INVALID');
 const consumed=await db.query('DELETE FROM social_oauth_states WHERE state_hash=$1 AND expires_at>now() RETURNING state_hash',[hashState(query.state)]);if(!consumed.rowCount)throw new InstagramError('OAUTH_STATE_INVALID');
 if(query.error||typeof query.code!=='string'||!query.code)throw new InstagramError('OAUTH_CANCELLED');
 const config=await instagramConfig(),key=await encryptionKey(),code=query.code.replace(/#_$/,'');
 const {token,expiresAt,permissions,profile}=config.login==='unified'?await unifiedLoginGrant(config,code):await instagramLoginGrant(config,code);
 const old=(await db.query("SELECT id FROM social_accounts WHERE provider='instagram' AND external_id=$1",[profile.id])).rows[0];const id=old?.id||`instagram-${profile.id}`;
 await db.query(`INSERT INTO social_accounts(id,external_id,username,display_name,account_type,profile_picture_url,permissions,status,token_expires_at,token_ciphertext,last_validated_at,settings)
 VALUES($1,$2,$3,$4,$5,$6,$7,'CONNECTED',$8,$9,now(),$10) ON CONFLICT(provider,external_id) DO UPDATE SET username=$3,display_name=$4,account_type=$5,profile_picture_url=$6,permissions=$7,status='CONNECTED',authorized_at=now(),token_issued_at=now(),token_expires_at=$8,token_ciphertext=$9,last_validated_at=now(),publishing_enabled=false,settings=social_accounts.settings||$10,connection_generation=social_accounts.connection_generation+1`,[id,profile.id,profile.username,profile.name||null,profile.account_type,profile.profile_picture_url||null,JSON.stringify(permissions),expiresAt,encryptToken(token,id,key),JSON.stringify({login:config.login})]);
 await audit(null,'instagram_oauth_connected',{accountId:id,permissions,permissionsSource:'OAUTH_EXCHANGE',login:config.login});return getAccount(id);
}
export async function validateConnection(id:string,expectedGeneration?:string|number){
 const account=await getAccount(id),generation=account.connection_generation;
 if(expectedGeneration!==undefined&&String(generation)!==String(expectedGeneration))throw new InstagramError('ACCOUNT_STATE_CHANGED');
 let snapshot:any;
 try{
  snapshot=await tokenSnapshot(id);
  if(String(snapshot.connection_generation)!==String(generation))throw new InstagramError('ACCOUNT_STATE_CHANGED');
  const provider=new InstagramProvider(snapshot.token,fetch,'v26.0',instagramCircuitStore,snapshot.login),profile=await provider.getProfile(account.external_id),permissions=account.permissions;
  if(profile.id!==account.external_id||(snapshot.login==='instagram'&&!['BUSINESS','MEDIA_CREATOR'].includes((profile.account_type||'').toUpperCase())))throw new InstagramError('PROFESSIONAL_ACCOUNT_REQUIRED');
  const status=requiredScopes(snapshot.login).every(s=>permissions.includes(s))?'CONNECTED':'INSUFFICIENT_PERMISSIONS';
  const changed=await db.query('UPDATE social_accounts SET status=$2,permissions=$3,last_validated_at=now(),username=$4,publishing_enabled=CASE WHEN $2=\'CONNECTED\' THEN publishing_enabled ELSE false END WHERE id=$1 AND connection_generation=$5 AND token_ciphertext=$6 AND status NOT IN(\'DISCONNECTED\',\'REVOKED\')',[id,status,JSON.stringify(permissions),profile.username,generation,snapshot.token_ciphertext]);
  if(!changed.rowCount)throw new InstagramError('ACCOUNT_STATE_CHANGED');
 }catch(e){
  if(e instanceof InstagramError&&e.code==='ACCOUNT_STATE_CHANGED')throw e;
  const status=e instanceof InstagramError&&e.code==='TOKEN_EXPIRED'?'EXPIRED':e instanceof InstagramError&&e.code==='TOKEN_INVALID'?'REAUTHORIZATION_REQUIRED':'ERROR';
  const changed=await db.query('UPDATE social_accounts SET status=$2,last_validated_at=now(),publishing_enabled=false WHERE id=$1 AND connection_generation=$3 AND token_ciphertext IS NOT NULL AND ($4::text IS NULL OR token_ciphertext=$4) AND status NOT IN(\'DISCONNECTED\',\'REVOKED\')',[id,status,generation,snapshot?.token_ciphertext??null]);
  if(!changed.rowCount)throw new InstagramError('ACCOUNT_STATE_CHANGED');throw e;
 }
 const current=await getAccount(id);if(String(current.connection_generation)!==String(generation)||['DISCONNECTED','REVOKED'].includes(current.status))throw new InstagramError('ACCOUNT_STATE_CHANGED');return current;
}
export async function refreshAccount(id:string){
 const row=(await db.query('SELECT token_issued_at,permissions,connection_generation,token_ciphertext,settings FROM social_accounts WHERE id=$1',[id])).rows[0];if(!row)throw new InstagramError('ACCOUNT_NOT_FOUND');
 // System-user tokens have no refresh endpoint; an expiring one needs a new consent.
 if(loginOf(row.settings)==='unified')throw new InstagramError('TOKEN_REFRESH_UNSUPPORTED');
 if(Date.now()-new Date(row.token_issued_at).getTime()<86400000)throw new InstagramError('TOKEN_TOO_YOUNG');if(!row.permissions.includes('instagram_business_basic'))throw new InstagramError('INSUFFICIENT_PERMISSIONS');
 const snapshot=await tokenSnapshot(id);if(String(snapshot.connection_generation)!==String(row.connection_generation)||snapshot.token_ciphertext!==row.token_ciphertext)throw new InstagramError('ACCOUNT_STATE_CHANGED');
 const url=new URL('https://graph.instagram.com/refresh_access_token');url.search=new URLSearchParams({grant_type:'ig_refresh_token',access_token:snapshot.token}).toString();
 const next=tokenPayload(await oauthRequest(url)),expiresAt=expiry(next);
 const changed=await db.query('UPDATE social_accounts SET token_ciphertext=$2,token_expires_at=$3,token_issued_at=now() WHERE id=$1 AND connection_generation=$4 AND token_ciphertext=$5 AND status NOT IN(\'DISCONNECTED\',\'REVOKED\')',[id,encryptToken(next.access_token,id,await encryptionKey()),expiresAt,row.connection_generation,snapshot.token_ciphertext]);
 if(!changed.rowCount)throw new InstagramError('ACCOUNT_STATE_CHANGED');await audit(null,'instagram_token_refreshed',{accountId:id,expiresAt});return validateConnection(id,row.connection_generation);
}
export async function disconnectAccount(id:string){
 await getAccount(id);
 await db.query("UPDATE social_accounts SET token_ciphertext=NULL,publishing_enabled=false,status='DISCONNECTED',connection_generation=connection_generation+1 WHERE id=$1",[id]);await audit(null,'instagram_account_disconnected',{accountId:id,remoteRevoked:false});return {...await getAccount(id),remoteRevoked:false,manualRevocationRequired:true,manualRevocationUrl:'https://www.instagram.com/accounts/manage_access/'};
}


