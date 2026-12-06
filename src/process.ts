import { spawn } from 'node:child_process';
import { EngineError, ProcessProgress } from './contracts';

export interface ProcessOptions { signal?: AbortSignal; timeoutMs?: number; cwd?: string; env?: NodeJS.ProcessEnv; duration?: number; onProgress?: (p: ProcessProgress)=>void }
export interface ProcessResult { stdout: string; stderr: string; seconds: number; exitCode: number }
export function runProcess(binary: string, args: string[], options: ProcessOptions={}): Promise<ProcessResult> {
  if (options.signal?.aborted) return Promise.reject(new EngineError('CANCELLED','Job cancelled'));
  return new Promise((resolve,reject)=>{
    const start=Date.now();
    const child=spawn(binary,args,{cwd:options.cwd,env:options.env||process.env,shell:false,detached:process.platform!=='win32',stdio:['ignore','pipe','pipe']});
    let stdout='',stderr='',pending='',timedOut=false,aborted=false;
    let killTimer:NodeJS.Timeout|undefined;
    const kill=()=>{
      try { if(process.platform==='win32')child.kill('SIGTERM');else if(child.pid)process.kill(-child.pid,'SIGTERM'); } catch {}
      killTimer=setTimeout(()=>{try{if(process.platform==='win32')child.kill('SIGKILL');else if(child.pid)process.kill(-child.pid,'SIGKILL');}catch{}},3000);killTimer.unref();
    };
    const abort=()=>{aborted=true;kill();};
    options.signal?.addEventListener('abort',abort,{once:true});
    const timeout=setTimeout(()=>{timedOut=true;kill();},options.timeoutMs??900_000);timeout.unref();
    const progress:ProcessProgress={outTimeSeconds:0};
    child.stdout.on('data',(chunk:Buffer)=>{
      const text=chunk.toString();stdout=(stdout+text).slice(-8_000_000);pending+=text;
      let index;
      while((index=pending.indexOf('\n'))>=0){
        const line=pending.slice(0,index).trim();pending=pending.slice(index+1);
        const [key,value]=line.split('=');
        if(key==='out_time_us')progress.outTimeSeconds=Math.max(0,Number(value)/1e6);
        if(key==='fps')progress.fps=Number(value);
        if(key==='speed')progress.speed=Number(value?.replace('x',''));
        if(key==='progress'){
          if(options.duration)progress.percent=Math.min(100,100*progress.outTimeSeconds/options.duration);
          options.onProgress?.({...progress});
        }
      }
    });
    child.stderr.on('data',(c:Buffer)=>{stderr=(stderr+c.toString()).slice(-2_000_000);});
    const cleanup=()=>{clearTimeout(timeout);if(killTimer)clearTimeout(killTimer);options.signal?.removeEventListener('abort',abort);};
    child.once('error',error=>{cleanup();reject(new EngineError('PROCESS_START',error.message));});
    child.once('close',(code)=>{
      cleanup();
      if(aborted)return reject(new EngineError('CANCELLED','Job cancelled'));
      if(timedOut)return reject(new EngineError('TIMEOUT','Process exceeded timeout',true));
      if(code!==0)return reject(new EngineError('PROCESS_FAILED',`${binary} exited ${code}: ${stderr.slice(-2500)}`));
      resolve({stdout,stderr,exitCode:0,seconds:(Date.now()-start)/1000});
    });
  });
}
export const ffmpeg=(args:string[],options:ProcessOptions={})=>runProcess('ffmpeg',['-hide_banner','-nostdin','-y','-threads',process.env.FFMPEG_THREADS||'2','-filter_threads','2','-filter_complex_threads','2',...args],options);
