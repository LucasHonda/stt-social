/* PostgreSQL integration, explicit fake provider transport; never calls the network.
   Run after npm run build with DATABASE_URL pointing at an authorized test database.
   Creates and drops only a unique schema; no existing tables are touched. */
const assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {Pool}=require('pg');
(async()=>{
 if(!process.env.DATABASE_URL)throw new Error('DATABASE_URL for authorized integration database is required');
 const schema='ai_test_'+randomBytes(10).toString('hex');
 const admin=new Pool({connectionString:process.env.DATABASE_URL});
 const tmp=await fs.mkdtemp(path.join(os.tmpdir(),'stt-ai-test-'));
 let db;const originalFetch=global.fetch;
 try{
  await admin.query('CREATE SCHEMA '+schema);
  const url=new URL(process.env.DATABASE_URL);url.searchParams.set('options','-c search_path='+schema);process.env.DATABASE_URL=url.toString();
  process.env.SOCIAL_ENCRYPTION_KEY_FILE=path.join(tmp,'key');await fs.writeFile(process.env.SOCIAL_ENCRYPTION_KEY_FILE,randomBytes(32));
  db=require('../dist/src/db').db;
  await require('../dist/src/editorial-db').migrateEditorial();
  const ai=require('../dist/src/editorial-ai');await ai.migrateAI();
  await db.query("INSERT INTO editorial_projects(id,name)VALUES('test-project','Isolated test')");
  const request={task:'caption',projectId:'test-project',runId:'isolated-run',prompt:'TEST FIXTURE: return caption',schema:{type:'object',additionalProperties:false,properties:{caption:{type:'string'}},required:['caption']},maxOutputTokens:100};
  const reservation=ai.estimateRequestCost(request,'gpt-6.1-terra');
  let calls=0;global.fetch=async(url,options)=>{calls++;assert.equal(url,'https://api.openai.com/v1/responses');const body=JSON.parse(options.body);assert.equal(body.store,false);assert.equal(body.service_tier,'default');assert.equal(body.text.format.strict,true);assert.equal(body.model,'gpt-6.1-terra');const observed=await admin.query('SELECT count(*)::int n FROM '+schema+'.ai_calls WHERE status=\'RESERVED\'');assert.ok(observed.rows[0].n>=1,'reservation must be visible to another connection before generation');await new Promise(r=>setTimeout(r,80));return new Response(JSON.stringify({status:'completed',usage:{input_tokens:20,output_tokens:5},output:[{content:[{type:'output_text',text:JSON.stringify({caption:'TEST ONLY'})}]}]}),{status:200});};
  await ai.setAISettings({paidEnabled:true,apiKey:'fake-test-key-never-used-online',taskModels:{caption:'gpt-6.1-terra'},budgets:{daily:reservation*1.5,monthly:reservation*1.5,project:reservation*1.5,run:reservation*1.5}});
  const results=await Promise.allSettled([ai.aiGenerate(request),ai.aiGenerate(request)]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1,'concurrent requests must not overspend');
  assert.equal(results.filter(r=>r.status==='rejected'&&r.reason.code==='AI_BUDGET_EXCEEDED').length,1);
  assert.equal(calls,1);const completed=results.find(r=>r.status==='fulfilled').value;assert.equal(completed.costActual,null);assert.deepEqual(completed.usage,{inputTokens:20,outputTokens:5});
  const cached=await ai.aiGenerate(request);assert.equal(cached.cached,true);assert.equal(calls,1);
  const stored=await db.query('SELECT key_cipher,config FROM ai_settings');assert.ok(!stored.rows[0].key_cipher.includes('fake-test-key'));assert.ok(!JSON.stringify(await ai.getAISettings()).includes('fake-test-key'));
  await ai.setAISettings({budgets:{daily:1,monthly:1,project:1,run:1}});
  global.fetch=async()=>{throw new Error('TEST_AMBIGUOUS_TRANSPORT_FAILURE');};
  await assert.rejects(()=>ai.aiGenerate({...request,prompt:'different test fixture'}),/TEST_AMBIGUOUS/);
  const ambiguous=await db.query("SELECT reserved_usd,status FROM ai_calls WHERE status='AMBIGUOUS'");assert.equal(ambiguous.rows.length,1);assert.ok(Number(ambiguous.rows[0].reserved_usd)>0);
  console.log(JSON.stringify({ok:true,transport:'ISOLATED_MOCK_NO_NETWORK',checks:['reservation committed before call','concurrent overspend prevented','real token fields recorded from fixture','actual cost unknown','cached response avoids request','encrypted key redacted','ambiguous reservation retained']}));
 }finally{global.fetch=originalFetch;if(db)await db.end();await admin.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE');await admin.end();await fs.rm(tmp,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
