import fs from 'node:fs';
import {publicationCli} from './publication-cli';
const args=process.argv.slice(2),command=args[0],sub=args[1];
function option(name:string){const i=args.indexOf('--'+name);return i<0?undefined:args[i+1];}
const base=process.env.STT_API_URL||'http://127.0.0.1:3180';
export async function api(path:string,method='GET',body?:unknown){
 const key=fs.readFileSync(process.env.API_KEY_FILE||'/run/secrets/internal_api_key','utf8').trim();
 const response=await fetch(base+path,{method,headers:{authorization:'Bearer '+key,'content-type':'application/json',...(option('key')?{'idempotency-key':option('key')!}:{})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(120_000)});
 const value=await response.json() as any;if(!response.ok)throw new Error(JSON.stringify(value));return value;
}
async function main(){
 let result:any;
 if(['instagram','publication','publishing'].includes(command))result=await publicationCli(args,api);
 else if(command==='health')result=await api('/health');
 else if(command==='capabilities')result=await api('/media/capabilities');
 else if(command==='timeline'&&['validate','dry-run'].includes(sub))result=await api('/timelines/'+sub,'POST',JSON.parse(fs.readFileSync(option('file')!,'utf8')));
 else if(['inspect','analyze','frames','scenes'].includes(command)){
  const options:Record<string,unknown>={};if(option('interval'))options.interval=Number(option('interval'));if(option('max-frames'))options.maxFrames=Number(option('max-frames'));
  result=await api('/media/'+command,'POST',{source:option('source'),options});
 }else if(command==='render')result=await api('/renders/reel','POST',{timeline:JSON.parse(fs.readFileSync(option('file')!,'utf8')),outputPrefix:option('output-prefix')});
 else if(command==='carousel')result=await api('/renders/carousel','POST',JSON.parse(fs.readFileSync(option('file')!,'utf8')));
 else if(command==='tool')result=await api('/media/tools/'+sub,'POST',JSON.parse(fs.readFileSync(option('file')!,'utf8')));
 else if(command==='jobs'){
  const id=option('id');
  result=sub==='list'?await api('/jobs?limit='+(option('limit')||20)+'&offset='+(option('offset')||0)):await api('/jobs/'+id+(sub==='status'?'':sub==='result'?'/result':sub==='logs'?'/logs':'/'+sub),['cancel','retry','cleanup'].includes(sub)?'POST':'GET');
 }else throw new Error('Commands: health, capabilities, inspect/analyze/frames/scenes --source mega:path; timeline validate/dry-run --file; render/carousel/tool --file; jobs list/status/result/logs/cancel/retry --id');
 if(args.includes('--wait')&&result.id){
  const timeout=Date.now()+Number(option('timeout')||3600)*1000;let last='';
  for(;;){const job=await api('/jobs/'+result.id);const status=job.status+':'+job.progress;if(status!==last){console.error(JSON.stringify({id:job.id,status:job.status,progress:job.progress,step:job.step}));last=status;}if(['COMPLETED','FAILED','CANCELLED'].includes(job.status)){result=job;if(job.status!=='COMPLETED')process.exitCode=1;break;}if(Date.now()>timeout)throw new Error('CLI wait timeout; job continues on NAS');await new Promise(r=>setTimeout(r,1000));}
 }
 console.log(JSON.stringify(result,null,2));
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
