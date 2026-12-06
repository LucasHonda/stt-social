/* Actual HTTP -> durable editorial worker -> personal Claude -> real render/review.
 * Synthetic acceptance project only. No publication or paid API calls. Resume IDs from state. */
const fs=require('node:fs/promises'),assert=require('node:assert/strict');
const root='/data/apps/stt-social',file=root+'/state/editorial-native-live.json';let report={startedAt:new Date().toISOString(),syntheticOnly:true,mocked:false,publicationRequested:false,runs:{}};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{try{
 try{report=JSON.parse(await fs.readFile(file,'utf8'));}catch{} delete report.error;
 const key=(await fs.readFile('/run/secrets/internal_api_key','utf8')).trim();
 const api=async(route,body)=>{const r=await fetch('http://127.0.0.1:3180'+route,{method:body===undefined?'GET':'POST',headers:{authorization:'Bearer '+key,'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(60000)});const value=await r.json();if(!r.ok)throw Error(JSON.stringify(value));return value;};
 const settings=await api('/editorial/ai/settings');assert.equal(settings.provider,'claude_code');assert.equal(settings.paidEnabled,false);assert.equal(settings.availableForGeneration,true);
 const save=()=>fs.writeFile(file,JSON.stringify(report,null,2));
 for(const type of ['CHAT','REEL']){
  let run=report.runs[type]?.id?await api('/editorial/runs/'+report.runs[type].id):null;
  if(!run){const media=await api('/editorial/media?projectId=acceptance-final&limit=20');const videos=media.items.filter(m=>m.type==='VIDEO');assert.equal(videos.length,3);
   run=await api('/editorial/runs',{projectId:'acceptance-final',type,manual:false,mediaIds:type==='REEL'?videos.map(m=>m.id):[],duration:20,preset:'minimal',goal:type==='CHAT'?'Resuma em portugues o acervo deste projeto sintetico, suas pendencias reais e uma sugestao editorial. Nao execute a sugestao. Nenhum arquivo mostra viagem real.':'Crie um Reel de demonstracao sintetica com os tres videos de teste, em torno de20 segundos, sem musica, preset minimal. Use apenas trechos dentro das duracoes inspecionadas. Legenda em portugues deve declarar explicitamente que sao padroes sinteticos e nao uma viagem real.',instructions:'Validacao tecnica real do provider pessoal. Nao publicar, nao aprovar, nao inventar lugares/pessoas/experiencias. Se a analise visual do catalogo estiver pendente, declare a limitacao e mantenha revisao humana. Musica nao autorizada: nenhuma.'});report.runs[type]={id:run.id};await save();
  }
  const deadline=Date.now()+35*60000;
  while(Date.now()<deadline&&!['COMPLETED','REQUIRES_REVIEW','FAILED','CANCELLED','WAITING_CONFIGURATION'].includes(run.status)){await sleep(3000);run=await api('/editorial/runs/'+run.id);console.error(JSON.stringify({type,id:run.id,status:run.status,render:run.render?.status}));}
  assert.equal(run.status,type==='CHAT'?'COMPLETED':'REQUIRES_REVIEW',JSON.stringify(run.error));assert.equal(run.result.source,'claude_code');assert.equal(run.publication_id,null);
  if(type==='CHAT')assert.ok(run.result.answer.length>10);
  else{assert.equal(run.render.status,'COMPLETED');assert.equal(run.result.review.technical.passed,true);assert.ok(run.result.sourceSnapshot.length>0);assert.ok(run.result.artifacts.some(a=>a.remote.endsWith('.mp4')));}
  report.runs[type]={id:run.id,status:run.status,renderJobId:run.render_job_id,source:run.result.source,result:run.result,plan:run.plan,events:run.events};await save();
 }
 report.ok=true;report.finishedAt=new Date().toISOString();await fs.writeFile(file,JSON.stringify(report,null,2));console.log(JSON.stringify({ok:true,runs:Object.fromEntries(Object.entries(report.runs).map(([k,v])=>[k,{id:v.id,status:v.status,renderJobId:v.renderJobId}]))}));
 }catch(error){report.ok=false;report.error={message:error.message};await fs.writeFile(file,JSON.stringify(report,null,2));console.error(JSON.stringify(report.error));process.exitCode=1;}
})();
