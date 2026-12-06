/* Unified Login (Facebook Login for Business + SUAT). Real isolated PostgreSQL; every Meta HTTP request mocked in this process. No public effects. */
const assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {Pool}=require('/app/node_modules/pg');
async function main(){
 const base='/data/apps/stt-social',schema='unified_oauth_'+crypto.randomBytes(6).toString('hex');
 const admin=new Pool({connectionString:process.env.DATABASE_URL}),originalFetch=global.fetch;
 const envNames=['DATABASE_URL','INSTAGRAM_CONFIG_FILE','SOCIAL_ENCRYPTION_KEY_FILE'],originalEnv=Object.fromEntries(envNames.map(k=>[k,process.env[k]]));
 const checks=[],fixtureSecrets=['fixture-app-secret','fixture-auth-code','fixture-suat'];
 let temp,db,created=false,current='initialization',failure=null,account,mode='normal',httpCalls=0;
 const result={at:new Date().toISOString(),infrastructure:'real PostgreSQL in random isolated schema',externalEffects:'Unified Login OAuth and every Meta HTTP request mocked; no real authorization or publication',checks};
 const check=async(name,fn)=>{current=name;await fn();checks.push({name,passed:true});};
 try{
  await admin.query('CREATE SCHEMA '+schema);created=true;
  const databaseUrl=new URL(originalEnv.DATABASE_URL);databaseUrl.searchParams.set('options','-c search_path='+schema);process.env.DATABASE_URL=databaseUrl.toString();
  temp=await fs.mkdtemp(path.join(os.tmpdir(),'stt-social-oauth-test-'));
  process.env.INSTAGRAM_CONFIG_FILE=path.join(temp,'instagram-fixture.json');process.env.SOCIAL_ENCRYPTION_KEY_FILE=path.join(temp,'encryption-fixture-key');
  await fs.writeFile(process.env.INSTAGRAM_CONFIG_FILE,JSON.stringify({appId:'123456789',appSecret:fixtureSecrets[0],redirectUri:'https://fixture.invalid/oauth/callback',apiVersion:'v26.0',login:'unified',configId:'555'}),{mode:0o600});
  await fs.writeFile(process.env.SOCIAL_ENCRYPTION_KEY_FILE,crypto.randomBytes(32),{mode:0o600});
  const database=require('/app/dist/src/db');db=database.db;
  const accounts=require('/app/dist/src/social-accounts'),{migratePublications}=require('/app/dist/src/publication-db'),{instagramConfig}=require('/app/dist/src/instagram');
  await database.migrate();await accounts.migrateSocialAccounts();await migratePublications();
  global.fetch=async(input,options={})=>{
   httpCalls++;const url=new URL(String(input));
   assert.equal(url.origin,'https://graph.facebook.com');
   if(url.pathname==='/v26.0/oauth/access_token'){
    assert.equal(url.searchParams.get('client_id'),'123456789');assert.equal(url.searchParams.get('client_secret'),fixtureSecrets[0]);assert.equal(url.searchParams.get('code'),fixtureSecrets[1]);assert.equal(url.searchParams.get('redirect_uri'),'https://fixture.invalid/oauth/callback');
    return Response.json({access_token:fixtureSecrets[2],token_type:'bearer'});
   }
   if(url.pathname==='/v26.0/debug_token'){
    assert.equal(url.searchParams.get('input_token'),fixtureSecrets[2]);assert.equal(url.searchParams.get('access_token'),'123456789|'+fixtureSecrets[0]);
    const scopes=mode==='missing-permission'?['instagram_basic']:['instagram_basic','instagram_content_publish','instagram_manage_insights'];
    return Response.json({data:{app_id:mode==='foreign-app'?'999':'123456789',is_valid:true,expires_at:0,scopes}});
   }
   assert.equal(options.headers.Authorization,'Bearer '+fixtureSecrets[2]);
   if(url.pathname==='/v26.0/me/assigned_instagram_accounts')return Response.json({data:mode==='two-accounts'?[{id:'17841',username:'a'},{id:'17842',username:'b'}]:mode==='no-accounts'?[]:[{id:'17841',username:'fixture_professional'}]});
   if(url.pathname==='/v26.0/17841')return mode==='revoked'?Response.json({error:{code:190,message:fixtureSecrets[2]}},{status:400}):Response.json({id:'17841',username:'fixture_professional',name:'Fixture'});
   throw Error('Unexpected mocked HTTP route');
  };
  const nextState=async()=>new URL((await accounts.connectInstagram()).authorizationUrl).searchParams.get('state');
  await check('config without login stays Instagram Login; unified requires numeric configId',async()=>{
   assert.equal((await instagramConfig()).login,'unified');
   await fs.writeFile(process.env.INSTAGRAM_CONFIG_FILE,JSON.stringify({appId:'123456789',appSecret:'x',redirectUri:'https://fixture.invalid/cb',apiVersion:'v26.0',login:'unified'}));await assert.rejects(instagramConfig(),/configId/);
   await fs.writeFile(process.env.INSTAGRAM_CONFIG_FILE,JSON.stringify({appId:'123456789',appSecret:'x',redirectUri:'https://fixture.invalid/cb',apiVersion:'v26.0'}));assert.equal((await instagramConfig()).login,'instagram');
   await fs.writeFile(process.env.INSTAGRAM_CONFIG_FILE,JSON.stringify({appId:'123456789',appSecret:fixtureSecrets[0],redirectUri:'https://fixture.invalid/oauth/callback',apiVersion:'v26.0',login:'unified',configId:'555'}));
  });
  let state;
  await check('connect URL is the Facebook dialog with config_id, code response, state and no scope',async()=>{
   const connection=await accounts.connectInstagram(),url=new URL(connection.authorizationUrl);state=url.searchParams.get('state');
   assert.equal(url.origin+url.pathname,'https://www.facebook.com/v26.0/dialog/oauth');assert.equal(url.searchParams.get('config_id'),'555');assert.equal(url.searchParams.get('client_id'),'123456789');
   assert.equal(url.searchParams.get('response_type'),'code');assert.equal(url.searchParams.get('override_default_response_type'),'true');assert.equal(url.searchParams.get('scope'),null);assert.match(state,/^[A-Za-z0-9_-]{43}$/);
   assert.deepEqual(connection.scopes,['instagram_basic','instagram_content_publish']);
  });
  await check('callback exchanges code, reads real scopes via debug_token and stores non-expiring encrypted SUAT',async()=>{
   account=await accounts.oauthCallback({state,code:fixtureSecrets[1]});assert.equal(account.status,'CONNECTED');assert.equal(account.publishing_enabled,false);assert.equal(account.external_id,'17841');assert.equal(account.username,'fixture_professional');
   assert.equal(account.token_expires_at,null);assert.deepEqual(account.settings,{login:'unified'});assert.ok(account.permissions.includes('instagram_content_publish'));
   assert.ok(fixtureSecrets.every(s=>!JSON.stringify(account).includes(s)));const row=(await db.query('SELECT token_ciphertext FROM social_accounts WHERE id=$1',[account.id])).rows[0];
   assert.match(row.token_ciphertext,/^v1\./);assert.ok(!row.token_ciphertext.includes(fixtureSecrets[2]));assert.equal(await accounts.accountToken(account.id),fixtureSecrets[2]);
  });
  await check('account provider for unified account targets graph.facebook.com and validation succeeds without expiry',async()=>{
   const provider=await accounts.accountProvider(account.id);assert.equal(provider.login,'unified');assert.equal(provider.host,'https://graph.facebook.com');
   const validated=await accounts.validateConnection(account.id);assert.equal(validated.status,'CONNECTED');
  });
  await check('refresh is unsupported for system-user tokens and sends no HTTP',async()=>{
   const before=httpCalls;await assert.rejects(accounts.refreshAccount(account.id),/TOKEN_REFRESH_UNSUPPORTED/);assert.equal(httpCalls,before);
  });
  for(const [scenario,code] of [['missing-permission','INSUFFICIENT_PERMISSIONS'],['foreign-app','OAUTH_TOKEN_INVALID'],['two-accounts','ACCOUNT_SELECTION_REQUIRED'],['no-accounts','NO_INSTAGRAM_ACCOUNT_ASSIGNED']])await check(scenario+' rejects authorization without replacing the stored token',async()=>{
   const next=await nextState();mode=scenario;await assert.rejects(accounts.oauthCallback({state:next,code:fixtureSecrets[1]}),new RegExp(code));mode='normal';assert.equal(await accounts.accountToken(account.id),fixtureSecrets[2]);
  });
  await check('an expiring unified token still expires and disables publishing without HTTP',async()=>{
   await db.query("UPDATE social_accounts SET token_expires_at=now()-interval '1 second',publishing_enabled=true WHERE id=$1",[account.id]);const before=httpCalls;await assert.rejects(accounts.validateConnection(account.id),/TOKEN_EXPIRED/);
   const a=await accounts.getAccount(account.id);assert.equal(a.status,'EXPIRED');assert.equal(a.publishing_enabled,false);assert.equal(httpCalls,before);
  });
  await check('revoked token error 190 closes account and disables publishing',async()=>{
   await db.query("UPDATE social_accounts SET token_expires_at=NULL,status='CONNECTED',publishing_enabled=true WHERE id=$1",[account.id]);mode='revoked';await assert.rejects(accounts.validateConnection(account.id),/TOKEN_INVALID/);mode='normal';
   const a=await accounts.getAccount(account.id);assert.equal(a.status,'REAUTHORIZATION_REQUIRED');assert.equal(a.publishing_enabled,false);
  });
  await check('reconnect keeps unified settings; disconnect removes ciphertext and sends no HTTP',async()=>{
   account=await accounts.oauthCallback({state:await nextState(),code:fixtureSecrets[1]});assert.equal(account.status,'CONNECTED');assert.deepEqual(account.settings,{login:'unified'});
   const before=httpCalls,a=await accounts.disconnectAccount(account.id);assert.equal(a.status,'DISCONNECTED');assert.equal(httpCalls,before);await assert.rejects(accounts.accountToken(account.id),/ACCOUNT_UNAVAILABLE/);
  });
  await check('audit contains lifecycle facts and no code, state, token, key or app secret',async()=>{
   const rows=(await db.query('SELECT event,details FROM publication_audit_logs')).rows,text=JSON.stringify(rows);for(const event of ['instagram_oauth_started','instagram_oauth_connected','instagram_oauth_rejected','instagram_account_disconnected'])assert.ok(rows.some(r=>r.event===event));
   for(const secret of [...fixtureSecrets,state,(await fs.readFile(process.env.SOCIAL_ENCRYPTION_KEY_FILE)).toString('base64')])assert.ok(!text.includes(secret));assert.ok(!/token_ciphertext|client_secret|authorizationUrl/.test(text));
  });
 }catch(e){failure={check:current,code:typeof e.code==='string'&&/^[A-Z_]+$/.test(e.code)?e.code:'ASSERTION_OR_TEST_FAILURE'};if(process.env.TEST_DEBUG)console.error(e);}
 finally{
  global.fetch=originalFetch;if(db)await db.end();
  if(created){if(!/^unified_oauth_[a-f0-9]{12}$/.test(schema))throw Error('Invalid cleanup scope');await admin.query('DROP SCHEMA '+schema+' CASCADE');}await admin.end();
  if(temp){if(path.dirname(temp)!==os.tmpdir()||!path.basename(temp).startsWith('stt-social-oauth-test-'))throw Error('Invalid fixture cleanup scope');await fs.rm(temp,{recursive:true,force:true});}
  for(const key of envNames)if(originalEnv[key]===undefined)delete process.env[key];else process.env[key]=originalEnv[key];
 }
 Object.assign(result,{passed:checks.length,failed:failure?1:0,failure,cleanupCompleted:true});await fs.writeFile(process.env.RESULT_FILE||base+'/state/unified-oauth.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));if(failure)process.exitCode=1;
}
main().catch(()=>{console.error(JSON.stringify({error:'OAUTH_TEST_INFRASTRUCTURE_OR_CLEANUP_FAILURE',secretsOmitted:true}));process.exitCode=1;});
