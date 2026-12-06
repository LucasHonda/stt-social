import os from 'node:os';
import fs from 'node:fs';
import { EngineError } from './contracts';
export function resourceSnapshot(){
 let available=os.freemem();
 try{const match=fs.readFileSync('/proc/meminfo','utf8').match(/MemAvailable:\s+(\d+) kB/);if(match)available=Number(match[1])*1024;}catch{}
 return {load1:os.loadavg()[0],availableMemoryBytes:available,maxLoad:Number(process.env.MAX_NAS_LOAD||'6'),minimumAvailableMemoryBytes:Number(process.env.MIN_AVAILABLE_MEMORY_BYTES||2*1024**3)};
}
export function assertResources(){const value=resourceSnapshot();if(value.load1>value.maxLoad||value.availableMemoryBytes<value.minimumAvailableMemoryBytes)throw new EngineError('BACKPRESSURE','NAS resources below admission threshold',true);return value;}
