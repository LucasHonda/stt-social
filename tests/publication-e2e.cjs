/* NAS end-to-end TEST mode: real MEGA, cache, media inspection, API, DB, Redis, worker. No Meta calls. */
const fs=require('node:fs/promises'),assert=require('node:assert/strict');
const {api}=require('/app/dist/src/cli');
async function main(){
 assert.deepEqual(await api('/publishing/settings'),{mode:'TEST',enabled:false});
 const common={schemaVersion:'1.0',accountId:'instagram-travel',caption:'STT Social — teste técnico de publicação automatizada.',hashtags:[],publication:{mode:'MANUAL_APPROVAL',scheduledAt:null,timezone:'America/Sao_Paulo'},options:{}};
 const plans=[{...common,type:'REEL',options:{transportRemux:true},media:[{provider:'mega',path:'rendered/reels/phase-1-demo/reel.mp4'}],cover:{provider:'mega',path:'rendered/reels/phase-1-demo/thumbnail.jpg'}},{...common,type:'CAROUSEL',media:Array.from({length:5},(_,i)=>({provider:'mega',path:'rendered/carousels/phase-1-demo/'+String(i+1).padStart(2,'0')+'.jpg'}))}];
 const checks=[];
 for(const plan of plans){
  const validation=await api('/publications/dry-run','POST',plan);assert.equal(validation.valid,true);
  const draft=await api('/publications/drafts','POST',plan);const preview=await api('/publications/'+draft.id+'/preview');assert.equal(preview.publicationSideEffects,false);
  const confirm={confirm:true,version:draft.version,planHash:draft.plan_hash};await api('/publications/'+draft.id+'/approve','POST',confirm);await api('/publications/'+draft.id+'/publish','POST',confirm);
  const deadline=Date.now()+15*60_000;let p;
  while(Date.now()<deadline){p=await api('/publications/'+draft.id+'/status');if(['TEST_COMPLETED','FAILED','PUBLICATION_UNKNOWN'].includes(p.status))break;await new Promise(r=>setTimeout(r,2000));}
  const result={id:draft.id,type:plan.type,status:p?.status,error:p?.error,result:p?.result,preview};checks.push(result);console.log(JSON.stringify({id:draft.id,type:plan.type,status:p?.status,error:p?.error}));
 }
 await fs.writeFile('/data/apps/stt-social/state/phase2-e2e.json',JSON.stringify({at:new Date().toISOString(),mode:'TEST',realMetaCalls:0,checks},null,2));
 assert.ok(checks.every(c=>c.status==='TEST_COMPLETED'),'Every selected artifact must pass actual media validation');
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
