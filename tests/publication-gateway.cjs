/* Real private MEGA/DB/cache plus HTTP gateway; no Meta requests and no printed delivery URLs. */
const assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs/promises');
const {prepareArtifacts,cleanupArtifacts}=require('/app/dist/src/publication-artifacts');const {issueDelivery,revokeDeliveries}=require('/app/dist/src/media-delivery');const {db}=require('/app/dist/src/db');
async function main(){const id=crypto.randomUUID(),checks=[];try{
 const prepared=await prepareArtifacts(id,{type:'PHOTO',media:[{provider:'mega',path:'rendered/carousels/phase-1-demo/01.jpg'}]});
 const issued=await issueDelivery(id,prepared.media[0],60),url='http://publication-public:3182'+new URL(issued.url).pathname;
 let response=await fetch(url,{method:'HEAD'});assert.equal(response.status,200);assert.equal(Number(response.headers.get('content-length')),prepared.media[0].size);assert.equal(response.headers.get('content-type'),'image/jpeg');checks.push('real HEAD content type and length');
 response=await fetch(url,{headers:{range:'bytes=0-9'}});assert.equal(response.status,206);const bytes=Buffer.from(await response.arrayBuffer());assert.equal(bytes.length,10);const file=await fs.open(prepared.media[0].path,'r');const expected=Buffer.alloc(10);await file.read(expected,0,10,0);await file.close();assert.deepEqual(bytes,expected);checks.push('real Range returns exact source bytes');
 assert.equal((await fetch(url,{headers:{range:'bytes=999999999-'}})).status,416);checks.push('invalid Range416');
 assert.equal((await fetch('http://publication-public:3182/health')).status,404);assert.equal((await fetch('http://publication-public:3182/publications/drafts')).status,404);checks.push('public process cannot expose internal API');
 assert.equal((await fetch('http://publication-public:3182/media-delivery/'+'a'.repeat(43))).status,404);checks.push('invalid opaque token rejected');
 await db.query('UPDATE media_delivery_tokens SET expires_at=now()-interval \'1 second\' WHERE token_id=$1',[issued.tokenId]);assert.equal((await fetch(url)).status,404);checks.push('expired token rejected');
 const second=await issueDelivery(id,prepared.media[0],60);await revokeDeliveries(id);assert.equal((await fetch('http://publication-public:3182'+new URL(second.url).pathname)).status,404);checks.push('revoked reusable token rejected');
 const cleanup=await cleanupArtifacts(id);assert.equal(cleanup.released,true);checks.push('verified cache cleanup and reservation release');
 const result={at:new Date().toISOString(),source:'real private MEGA photo',publicExposure:false,tests:checks,passed:checks.length,failed:0};await fs.writeFile('/data/apps/stt-social/state/phase2-gateway.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
 }finally{await revokeDeliveries(id);await cleanupArtifacts(id).catch(()=>{});await db.end();}}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
