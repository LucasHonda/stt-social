import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { encryptToken,decryptToken } from '../src/social-crypto';
import { InstagramProvider as RealInstagramProvider,InstagramError,retryAfterSeconds,InstagramCircuitStore } from '../src/instagram';

function circuitStore():InstagramCircuitStore{const states=new Map<string,{failures:number;openUntil:number}>();return {async read(k){return states.get(k)||{failures:0,openUntil:0};},async fail(k){const failures=(states.get(k)?.failures||0)+1;states.set(k,{failures,openUntil:failures>=5?Date.now()+60000:0});},async reset(k){states.delete(k);}};}
class InstagramProvider extends RealInstagramProvider{constructor(token:string,fetcher:typeof fetch){super(token,fetcher,'v26.0',circuitStore());}}

test('tokens authenticated and bound to account; modifications cannot decrypt',()=>{
 const key=randomBytes(32),cipher=encryptToken('mock-secret','account-a',key);assert.equal(decryptToken(cipher,'account-a',key),'mock-secret');assert.ok(!cipher.includes('mock-secret'));
 assert.throws(()=>decryptToken(cipher,'account-b',key));assert.throws(()=>decryptToken(cipher,'account-a',randomBytes(32)));assert.throws(()=>decryptToken(cipher.slice(0,-4)+'AAAA','account-a',key));
});
test('Retry-After accepts only positive seconds or future HTTP dates',()=>{assert.equal(retryAfterSeconds('3'),3);assert.equal(retryAfterSeconds('-1'),null);assert.equal(retryAfterSeconds('0'),null);assert.equal(retryAfterSeconds('invalid'),null);assert.equal(retryAfterSeconds('Wed, 21 Oct 2015 07:28:00 GMT',0),1445412480);});
test('official Instagram host/version and profile normalization, no token in URL',async()=>{
 let called=false;const provider=new InstagramProvider('mock-secret',async(input,options)=>{const url=new URL(String(input));assert.equal(url.origin,'https://graph.instagram.com');assert.equal(url.pathname,'/v26.0/me');assert.ok(!url.toString().includes('mock-secret'));assert.equal((options?.headers as any).Authorization,'Bearer mock-secret');called=true;return Response.json({data:[{user_id:'123',username:'mock',account_type:'Business'}]});});
 assert.equal((await provider.getProfile('me')).id,'123');assert.ok(called);assert.equal((await provider.getCapabilities()).resumableUpload,false);await assert.rejects(()=>provider.uploadVideo('123','unused'),/RESUMABLE_REQUIRES_FACEBOOK_LOGIN/);
});
test('publish transport failures ambiguous and never retried; errors omit raw URL/token',async()=>{
 let calls=0;const p=new InstagramProvider('secret',async()=>{calls++;throw new Error('https://example.com?token=secret');});await assert.rejects(()=>p.publish('1','2'),(e:any)=>e instanceof InstagramError&&e.ambiguous&&!e.message.includes('secret'));assert.equal(calls,1);
});
test('publish server errors never retried, rate limit carries Retry-After',async()=>{
 let calls=0;const p=new InstagramProvider('secret',async()=>{calls++;return Response.json({error:{code:4,message:'secret'}},{status:429,headers:{'retry-after':'60'}});});await assert.rejects(()=>p.publish('1','2'),(e:any)=>e.code==='RATE_LIMIT'&&e.retryAfter===60&&e.recoverable&&!e.message.includes('secret'));assert.equal(calls,1);
});
test('safe GET retries transient network failure then returns actual profile',async()=>{
 let calls=0;const p=new InstagramProvider('secret',async()=>{calls++;if(calls===1)throw Error('offline');return Response.json({user_id:'1',username:'mock'});});assert.equal((await p.getProfile('1')).username,'mock');assert.equal(calls,2);
});
test('unsupported insight metrics are null, available metrics retain actual values',async()=>{
 const p=new InstagramProvider('secret',async(input)=>new URL(String(input)).searchParams.get('metric')==='reach'?Response.json({data:[{values:[{value:4}]}]}):Response.json({error:{code:100}},{status:400}));const result=await p.getInsights('1');assert.equal(result.reach,4);assert.equal(result.views,null);assert.equal(result.saved,null);
});

test('OAuth CSRF rejects missing, expired or already consumed state before token exchange',async()=>{
 const {db}=await import('../src/db');const {oauthCallback}=await import('../src/social-accounts');const original=db.query;let queries=0;
 (db as any).query=async()=>{queries++;return {rowCount:0,rows:[]};};
 try{await assert.rejects(()=>oauthCallback({code:'mock'}),/OAUTH_STATE_INVALID/);assert.equal(queries,1);await assert.rejects(()=>oauthCallback({state:'a'.repeat(43),code:'mock'}),/OAUTH_STATE_INVALID/);assert.equal(queries,3);}finally{db.query=original;}
});

test('publish success without media ID is ambiguous and cannot be assumed failed',async()=>{const p=new InstagramProvider('secret',async()=>Response.json({}));await assert.rejects(()=>p.publish('1','2'),(e:any)=>e.ambiguous&&e.code==='PUBLISH_RESULT_MISSING');});


test('undocumented permission and revocation capabilities issue no network calls',async()=>{let calls=0;const p=new InstagramProvider('secret',async()=>{calls++;return Response.json({});});await assert.rejects(()=>p.getPermissions('1'),/CAPABILITY_UNSUPPORTED/);await assert.rejects(()=>p.revoke('1'),/CAPABILITY_UNSUPPORTED/);assert.equal(calls,0);});
test('circuit persists across provider instances, opens after five GET failures for sixty seconds',async()=>{
 const store=circuitStore();let calls=0;const mock=async()=>{calls++;throw Error('offline');};const first=new RealInstagramProvider('mock-circuit',mock,'v26.0',store);await assert.rejects(()=>first.getProfile('1'));
 const restarted=new RealInstagramProvider('mock-circuit',mock,'v26.0',store);await assert.rejects(()=>restarted.getProfile('1'),(e:any)=>e.code==='CIRCUIT_OPEN'&&e.retryAfter>0&&e.retryAfter<=60);assert.equal(calls,5);await assert.rejects(()=>restarted.publish('1','2'),/CIRCUIT_OPEN/);assert.equal(calls,5);
});
test('unknown account throws; historical permissions explicitly lack live verification',async()=>{
 const {db}=await import('../src/db');const {getAccount,accountPermissions}=await import('../src/social-accounts');const original=db.query;
 try{(db as any).query=async()=>({rows:[]});await assert.rejects(()=>getAccount('absent'),/ACCOUNT_NOT_FOUND/);(db as any).query=async()=>({rows:[{id:'mock',permissions:['basic'],authorized_at:'2026-12-05'}]});assert.deepEqual(await accountPermissions('mock'),{permissions:['basic'],source:'OAUTH_EXCHANGE',grantedAt:'2026-12-05',liveVerified:false});}finally{db.query=original;}
});

test('disconnect erases local token and audits without claiming remote revocation',async()=>{
 const {db}=await import('../src/db');const {disconnectAccount}=await import('../src/social-accounts');const original=db.query;const calls:Array<{sql:string;values:any}>=[];
 (db as any).query=async(sql:string,values:any)=>{calls.push({sql,values});return {rows:[{id:'account',permissions:[],authorized_at:'date',status:sql.includes('SELECT')?'DISCONNECTED':undefined}]};};
 try{const result=await disconnectAccount('account');assert.equal(result.remoteRevoked,false);assert.equal(result.manualRevocationRequired,true);assert.ok(calls.some(c=>c.sql.includes('token_ciphertext=NULL')));const audit=calls.find(c=>c.sql.includes('publication_audit_logs'));assert.ok(audit);assert.equal(audit.values[1],'instagram_account_disconnected');assert.deepEqual(audit.values[3],{accountId:'account',remoteRevoked:false});}finally{db.query=original;}
});
test('refresh refuses tokens younger than 24 hours without contacting Meta',async()=>{
 const {db}=await import('../src/db');const {refreshAccount}=await import('../src/social-accounts');const original=db.query;
 (db as any).query=async()=>({rows:[{token_issued_at:new Date().toISOString(),permissions:['instagram_business_basic']}]});
 try{await assert.rejects(()=>refreshAccount('account'),/TOKEN_TOO_YOUNG/);}finally{db.query=original;}
});

test('disconnect wins deferred refresh and validation success/failure without restored token or status',async()=>{
 const {db}=await import('../src/db');const accounts=await import('../src/social-accounts');const fs=await import('node:fs/promises'),os=await import('node:os'),path=await import('node:path');
 const originalQuery=db.query,originalFetch=global.fetch,originalKey=process.env.SOCIAL_ENCRYPTION_KEY_FILE;
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'social-race-test-')),key=randomBytes(32);process.env.SOCIAL_ENCRYPTION_KEY_FILE=path.join(directory,'fixture-key');await fs.writeFile(process.env.SOCIAL_ENCRYPTION_KEY_FILE,key);
 try{for(const scenario of ['refresh','validation-success','validation-error']){
  const row:any={id:'fixture',external_id:'123',username:'mock',account_type:'Business',connection_generation:'1',status:'CONNECTED',publishing_enabled:true,permissions:['instagram_business_basic','instagram_business_content_publish','instagram_business_manage_insights'],token_issued_at:new Date(Date.now()-90000000),token_expires_at:new Date(Date.now()+86400000),token_ciphertext:encryptToken('mock-old-token','fixture',key)};
  (db as any).query=async(sql:string,values:any[]=[])=>{
   if(sql.startsWith('SELECT')&&sql.includes('FROM social_accounts'))return {rows:[{...row}],rowCount:1};
   if(sql.includes('SET token_ciphertext=NULL')){row.token_ciphertext=null;row.status='DISCONNECTED';row.connection_generation='2';row.publishing_enabled=false;return {rows:[],rowCount:1};}
   if(sql.startsWith('UPDATE social_accounts')){
    const generation=sql.includes('SET token_ciphertext=$2')?values[3]:sql.includes('permissions=$3')?values[4]:values[2];
    const current=String(generation)===row.connection_generation&&!['DISCONNECTED','REVOKED'].includes(row.status)&&row.token_ciphertext!==null;
    assert.equal(current,false,'stale operation must fail its connection generation CAS');return {rows:[],rowCount:0};
   }
   return {rows:[],rowCount:1};
  };
  let entered!:()=>void,release!:()=>void;const started=new Promise<void>(r=>{entered=r;}),wait=new Promise<void>(r=>{release=r;});
  global.fetch=async()=>{entered();await wait;return scenario==='refresh'?Response.json({access_token:'mock-new-token',expires_in:5184000}):scenario==='validation-error'?Response.json({error:{code:190}},{status:400}):Response.json({user_id:'123',username:'mock',account_type:'Business'});};
  const pending=(scenario==='refresh'?accounts.refreshAccount('fixture'):accounts.validateConnection('fixture')).then(()=>({code:'UNEXPECTED_SUCCESS'}),(e:any)=>({code:e.code}));
  await started;await accounts.disconnectAccount('fixture');release();assert.equal((await pending).code,'ACCOUNT_STATE_CHANGED');assert.equal(row.status,'DISCONNECTED');assert.equal(row.token_ciphertext,null);assert.equal(row.publishing_enabled,false);await assert.rejects(()=>accounts.accountToken('fixture'),/ACCOUNT_UNAVAILABLE/);
 }}finally{db.query=originalQuery;global.fetch=originalFetch;if(originalKey===undefined)delete process.env.SOCIAL_ENCRYPTION_KEY_FILE;else process.env.SOCIAL_ENCRYPTION_KEY_FILE=originalKey;await fs.rm(directory,{recursive:true,force:true});}
});
test('unified login uses graph.facebook.com, professional-only profile fields and assigned accounts',async()=>{
 const seen:string[]=[];const p=new RealInstagramProvider('mock-suat',async(input,options)=>{const url=new URL(String(input));seen.push(url.pathname);assert.equal(url.origin,'https://graph.facebook.com');assert.ok(!url.toString().includes('mock-suat'));assert.equal((options?.headers as any).Authorization,'Bearer mock-suat');
  if(url.pathname==='/v26.0/me/assigned_instagram_accounts'){assert.equal(url.searchParams.get('fields'),'id,username');return Response.json({data:[{id:'17841',username:'mock'}]});}
  assert.equal(url.searchParams.get('fields'),'id,username,name,profile_picture_url');return Response.json({id:'17841',username:'mock'});},'v26.0',circuitStore(),'unified');
 assert.deepEqual(await p.assignedAccounts(),[{id:'17841',username:'mock'}]);assert.equal((await p.getProfile('17841')).id,'17841');assert.equal((await p.getCapabilities()).login,'unified');assert.deepEqual(seen,['/v26.0/me/assigned_instagram_accounts','/v26.0/17841']);
 await assert.rejects(()=>new InstagramProvider('secret',async()=>Response.json({})).assignedAccounts(),/CAPABILITY_UNSUPPORTED/);
});
test('publish permission accepted from either login, never from basic scopes alone',async()=>{
 const {canPublish}=await import('../src/instagram');assert.equal(canPublish(['instagram_business_content_publish']),true);assert.equal(canPublish(['instagram_basic','instagram_content_publish']),true);assert.equal(canPublish(['instagram_basic']),false);assert.equal(canPublish(null),false);
});
