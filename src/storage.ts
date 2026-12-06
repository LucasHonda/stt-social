import { spawn } from 'node:child_process';
import { EngineError } from './contracts';
export const storageBase=process.env.STT_STORAGE_BASE||'/data/apps/stt-social';
export function storage<T=any>(request:Record<string,unknown>,signal?:AbortSignal):Promise<T>{
 if(signal?.aborted)return Promise.reject(new EngineError('CANCELLED','Job cancelled'));
 return new Promise((resolve,reject)=>{
  const child=spawn('python3',[storageBase+'/scripts/media-storage.py'],{shell:false,detached:true,stdio:['pipe','pipe','pipe'],env:process.env});
  let out='',err='';let aborted=false,timedOut=false;
  const kill=()=>{try{if(child.pid)process.kill(-child.pid,'SIGTERM');}catch{};const timer=setTimeout(()=>{try{if(child.pid)process.kill(-child.pid,'SIGKILL');}catch{}},3000);timer.unref();};
  const abort=()=>{aborted=true;kill();};signal?.addEventListener('abort',abort,{once:true});
  const timeout=setTimeout(()=>{timedOut=true;kill();},2_900_000);timeout.unref();
  child.stdout.on('data',c=>{out=(out+c).slice(-8_000_000);});child.stderr.on('data',c=>{err=(err+c).slice(-5000);});
  child.on('error',()=>{clearTimeout(timeout);signal?.removeEventListener('abort',abort);reject(new EngineError('STORAGE_START','Storage subprocess unavailable'));});
  child.on('close',code=>{
   clearTimeout(timeout);signal?.removeEventListener('abort',abort);
   if(aborted)return reject(new EngineError('CANCELLED','Job cancelled'));
   if(timedOut)return reject(new EngineError('STORAGE_TIMEOUT','Storage timeout',true));
   if(code!==0)return reject(new EngineError(code===4?'CAPACITY':code===3?'SOURCE_NOT_FOUND':'STORAGE_FAILED','Storage failed with exit '+code,code===5));
   try{resolve(JSON.parse(out));}catch{reject(new EngineError('STORAGE_RESPONSE','Invalid storage response'));}
  });
  child.stdin.end(JSON.stringify(request));
 });
}
