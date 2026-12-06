/* Real isolated PostgreSQL; OAuth/Meta HTTP entirely mocked in this process. No public effects. */
const assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {Pool}=require('/app/node_modules/pg');
async function main(){
 const base='/data/apps/stt-social',schema='phase2_oauth_'+crypto.randomBytes(6).toString('hex');
 const admin=new Pool({connectionString:process.env.DATABASE_URL}),originalFetch=global.fetch;
 const envNames=['DATABASE_URL','INSTAGRAM_CONFIG_FILE','SOCIAL_ENCRYPTION_KEY_FILE'],originalEnv=Object.fromEntries(envNames.map(k=>[k,process.env[k]]));
 const checks=[],fixtureSecrets=['fixture-app-secret','fixture-auth-code','fixture-short-token','fixture-long-token','fixture-refreshed-token'];
 let temp,db,created=false,current='initialization',failure=null,account,mode='normal',httpCalls=0,gate;
 const result={at:new Date().toISOString(),infrastructure:'real PostgreSQL in random isolated schema',externalEffects:'OAuth and every Meta HTTP request mocked; no real authorization or publication',checks};
 const check=async(name,fn)=>{current=name;await fn();checks.push({name,passed:true});};
 try{
  await admin.query('CREATE SCHEMA '+schema);created=true;
  const databaseUrl=new URL(originalEnv.DATABASE_URL);databaseUrl.searchParams.set('options','-c search_path='+schema);process.env.DATABASE_URL=databaseUrl.toString();
  temp=await fs.mkdtemp(path.join(os.tmpdir(),'stt-social-oauth-test-'));
  process.env.INSTAGRAM_CONFIG_FILE=path.join(temp,'instagram-fixture.json');process.env.SOCIAL_ENCRYPTION_KEY_FILE=path.join(temp,'encryption-fixture-key');
  await fs.writeFile(process.env.INSTAGRAM_CONFIG_FILE,JSON.stringify({appId:'123456789',appSecret:fixtureSecrets[0],redirectUri:'https://fixture.invalid/oauth/callback',apiVersion:'v26.0'}),{mode:0o600});
  await fs.writeFile(process.env.SOCIAL_ENCRYPTION_KEY_FILE,crypto.randomBytes(32),{mode:0o600});
  const database=require('/app/dist/src/db');db=database.db;
  const accounts=require('/app/dist/src/social-accounts'),{migratePublications}=require('/app/dist/src/publication-db');
  const {INSTAGRAM_SCOPES,InstagramProvider,instagramCircuitStore}=require('/app/dist/src/instagram');
  await database.migrate();await accounts.migrateSocialAccounts();await migratePublications();
  global.fetch=async(input,options={})=>{
   httpCalls++;const url=new URL(String(input)),body=new URLSearchParams(options.body);
   if(gate&&((gate.route==='refresh'&&url.pathname==='/refresh_access_token')||(gate.route==='profile'&&url.pathname==='/v26.0/987654321'))){const held=gate;gate=null;held.started();await held.wait;return held.response;}
   if(url.origin==='https://api.instagram.com'&&url.pathname==='/oauth/access_token'){
    assert.equal(options.method,'POST');assert.equal(body.get('client_secret'),fixtureSecrets[0]);assert.equal(body.get('code'),fixtureSecrets[1]);
    return Response.json({data:[{access_token:fixtureSecrets[2],user_id:'987654321',permissions:(mode==='missing-permission'?INSTAGRAM_SCOPES.slice(0,1):INSTAGRAM_SCOPES).join(',')}]});
   }
   if(url.origin==='https://graph.instagram.com'&&url.pathname==='/access_token'){
    assert.equal(url.searchParams.get('grant_type'),'ig_exchange_token');assert.equal(url.searchParams.get('access_token'),fixtureSecrets[2]);assert.equal(url.searchParams.get('client_secret'),fixtureSecrets[0]);
    return Response.json({access_token:fixtureSecrets[3],expires_in:60*86400});
   }
   if(url.origin==='https://graph.instagram.com'&&url.pathname==='/refresh_access_token'){
    assert.equal(url.searchParams.get('grant_type'),'ig_refresh_token');assert.equal(url.searchParams.get('access_token'),fixtureSecrets[3]);return Response.json({access_token:fixtureSecrets[4],expires_in:60*86400});
   }
   if(url.origin==='https://graph.instagram.com'&&['/v26.0/me','/v26.0/987654321'].includes(url.pathname)){
    assert.ok([fixtureSecrets[3],fixtureSecrets[4]].some(t=>options.headers.Authorization==='Bearer '+t));
    return mode==='revoked'?Response.json({error:{code:190,message:fixtureSecrets[3]}},{status:400}):Response.json({data:[{user_id:'987654321',username:'fixture_professional',name:'Fixture',account_type:'Business'}]});
   }
   throw Error('Unexpected mocked HTTP route');
  };
  let state;
  await check('connect URL and hashed expiring state persisted, no plaintext state in SQL',async()=>{
   const connection=await accounts.connectInstagram(),url=new URL(connection.authorizationUrl);state=url.searchParams.get('state');assert.equal(url.origin,'https://www.instagram.com');assert.equal(url.searchParams.get('scope'),INSTAGRAM_SCOPES.join(','));
   const rows=(await db.query('SELECT * FROM social_oauth_states')).rows;assert.equal(rows.length,1);assert.equal(rows[0].state_hash,crypto.createHash('sha256').update(state).digest('hex'));assert.ok(!JSON.stringify(rows).includes(state));assert.ok(rows[0].expires_at>Date.now());
  });
  await check('full wrapped OAuth exchange stores AES ciphertext and returns safe metadata',async()=>{
   account=await accounts.oauthCallback({state,code:fixtureSecrets[1]});assert.equal(account.status,'CONNECTED');assert.equal(account.publishing_enabled,false);assert.equal(account.permissionsVerification.liveVerified,false);
   for(const key of ['token_ciphertext','access_token','appSecret','token_issued_at'])assert.equal(Object.hasOwn(account,key),false);
   assert.ok(fixtureSecrets.every(s=>!JSON.stringify(account).includes(s)));const row=(await db.query('SELECT token_ciphertext,token_expires_at FROM social_accounts WHERE id=$1',[account.id])).rows[0];
   assert.match(row.token_ciphertext,/^v1\./);assert.ok(!row.token_ciphertext.includes(fixtureSecrets[3]));assert.equal(await accounts.accountToken(account.id),fixtureSecrets[3]);assert.ok(row.token_expires_at>Date.now()+59*86400000);
  });
  await check('consumed state replay and explicitly expired state rejected without HTTP',async()=>{
   let before=httpCalls;await assert.rejects(accounts.oauthCallback({state,code:fixtureSecrets[1]}),/OAUTH_STATE_INVALID/);assert.equal(httpCalls,before);
   const expired=new URL((await accounts.connectInstagram()).authorizationUrl).searchParams.get('state');await db.query("UPDATE social_oauth_states SET expires_at=now()-interval '1 second'");before=httpCalls;
   await assert.rejects(accounts.oauthCallback({state:expired,code:fixtureSecrets[1]}),/OAUTH_STATE_INVALID/);assert.equal(httpCalls,before);
  });
  await check('missing granted permissions rejects authorization without replacing account token',async()=>{
   const next=new URL((await accounts.connectInstagram()).authorizationUrl).searchParams.get('state');mode='missing-permission';await assert.rejects(accounts.oauthCallback({state:next,code:fixtureSecrets[1]}),/INSUFFICIENT_PERMISSIONS/);mode='normal';assert.equal(await accounts.accountToken(account.id),fixtureSecrets[3]);
  });
  await check('refresh eligible token exchanges safely and validates actual professional profile',async()=>{
   await db.query("UPDATE social_accounts SET token_issued_at=now()-interval '25 hours' WHERE id=$1",[account.id]);const refreshed=await accounts.refreshAccount(account.id);assert.equal(refreshed.status,'CONNECTED');assert.equal(await accounts.accountToken(account.id),fixtureSecrets[4]);assert.equal(refreshed.permissionsVerification.liveVerified,false);
  });
  await check('expired token transitions EXPIRED and disables publishing without HTTP',async()=>{
   await db.query("UPDATE social_accounts SET token_expires_at=now()-interval '1 second',publishing_enabled=true WHERE id=$1",[account.id]);const before=httpCalls;await assert.rejects(accounts.validateConnection(account.id),/TOKEN_EXPIRED/);const a=await accounts.getAccount(account.id);assert.equal(a.status,'EXPIRED');assert.equal(a.publishing_enabled,false);assert.equal(httpCalls,before);
  });
  await check('revoked token error 190 closes account and disables publishing',async()=>{
   await db.query("UPDATE social_accounts SET token_expires_at=now()+interval '1 day',status='CONNECTED',publishing_enabled=true WHERE id=$1",[account.id]);mode='revoked';await assert.rejects(accounts.validateConnection(account.id),/TOKEN_INVALID/);mode='normal';const a=await accounts.getAccount(account.id);assert.equal(a.status,'REAUTHORIZATION_REQUIRED');assert.equal(a.publishing_enabled,false);
  });
  await check('disconnect removes ciphertext, reports manual revocation and sends no HTTP',async()=>{
   const before=httpCalls,a=await accounts.disconnectAccount(account.id);assert.equal(a.remoteRevoked,false);assert.equal(a.manualRevocationRequired,true);assert.equal(a.status,'DISCONNECTED');assert.equal(httpCalls,before);assert.equal((await db.query('SELECT token_ciphertext FROM social_accounts WHERE id=$1',[account.id])).rows[0].token_ciphertext,null);
  });
  for(const scenario of ['refresh','validation-success','validation-error'])await check('disconnect wins deferred '+scenario+' and stale operation cannot restore credentials/status',async()=>{
   const next=new URL((await accounts.connectInstagram()).authorizationUrl).searchParams.get('state');account=await accounts.oauthCallback({state:next,code:fixtureSecrets[1]});const generation=account.connection_generation;
   await db.query("UPDATE social_accounts SET token_issued_at=now()-interval '25 hours',publishing_enabled=true WHERE id=$1",[account.id]);
   let started,release;const entered=new Promise(r=>{started=r;}),wait=new Promise(r=>{release=r;});
   const response=scenario==='refresh'?Response.json({access_token:fixtureSecrets[4],expires_in:60*86400}):scenario==='validation-error'?Response.json({error:{code:190}},{status:400}):Response.json({user_id:'987654321',username:'fixture_professional',account_type:'Business'});
   gate={route:scenario==='refresh'?'refresh':'profile',started,wait,response};
   const operation=(scenario==='refresh'?accounts.refreshAccount(account.id):accounts.validateConnection(account.id)).then(()=>({code:'UNEXPECTED_SUCCESS'}),e=>({code:e.code}));
   await entered;await accounts.disconnectAccount(account.id);release();assert.equal((await operation).code,'ACCOUNT_STATE_CHANGED');
   const row=(await db.query('SELECT status,token_ciphertext,publishing_enabled,connection_generation FROM social_accounts WHERE id=$1',[account.id])).rows[0];assert.equal(row.status,'DISCONNECTED');assert.equal(row.token_ciphertext,null);assert.equal(row.publishing_enabled,false);assert.ok(BigInt(row.connection_generation)>BigInt(generation));await assert.rejects(accounts.accountToken(account.id),/ACCOUNT_UNAVAILABLE/);
  });
  await check('persisted circuit survives provider recreation and blocks HTTP after five failures',async()=>{
   const token='fixture-circuit-token',key='instagram-circuit:'+crypto.createHash('sha256').update(token).digest('hex');for(let i=0;i<5;i++)await instagramCircuitStore.fail(key);
   const before=httpCalls;await assert.rejects(new InstagramProvider(token).getProfile('987654321'),/CIRCUIT_OPEN/);assert.equal(httpCalls,before);assert.ok((await instagramCircuitStore.read(key)).openUntil>Date.now());
  });
  await check('audit contains lifecycle facts and no code, state, token, key or app secret',async()=>{
   const rows=(await db.query('SELECT event,details FROM publication_audit_logs')).rows,text=JSON.stringify(rows);for(const event of ['instagram_oauth_started','instagram_oauth_connected','instagram_oauth_rejected','instagram_token_refreshed','instagram_account_disconnected'])assert.ok(rows.some(r=>r.event===event));
   for(const secret of [...fixtureSecrets,state,(await fs.readFile(process.env.SOCIAL_ENCRYPTION_KEY_FILE)).toString('base64')])assert.ok(!text.includes(secret));assert.ok(!/token_ciphertext|client_secret|authorizationUrl/.test(text));
  });
 }catch(e){failure={check:current,code:typeof e.code==='string'&&/^[A-Z_]+$/.test(e.code)?e.code:'ASSERTION_OR_TEST_FAILURE'};}
 finally{
  global.fetch=originalFetch;if(db)await db.end();
  if(created){if(!/^phase2_oauth_[a-f0-9]{12}$/.test(schema))throw Error('Invalid cleanup scope');await admin.query('DROP SCHEMA '+schema+' CASCADE');}await admin.end();
  if(temp){if(path.dirname(temp)!==os.tmpdir()||!path.basename(temp).startsWith('stt-social-oauth-test-'))throw Error('Invalid fixture cleanup scope');await fs.rm(temp,{recursive:true,force:true});}
  for(const key of envNames)if(originalEnv[key]===undefined)delete process.env[key];else process.env[key]=originalEnv[key];
 }
 Object.assign(result,{passed:checks.length,failed:failure?1:0,failure,cleanupCompleted:true});await fs.writeFile(base+'/state/phase2-oauth.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));if(failure)process.exitCode=1;
}
main().catch(()=>{console.error(JSON.stringify({error:'OAUTH_TEST_INFRASTRUCTURE_OR_CLEANUP_FAILURE',secretsOmitted:true}));process.exitCode=1;});
