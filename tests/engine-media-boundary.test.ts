import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import path from 'node:path';import os from 'node:os';import http from 'node:http';
import {inspectMedia} from '../src/media';
test('untrusted media cannot follow an embedded network playlist',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'stt-boundary-'));process.env.CACHE_ROOT=root;let hits=0;
 const server=http.createServer((req,res)=>{hits++;res.writeHead(200,{'content-type':'video/mp2t'});res.end('not a video transport stream');});
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{const port=(server.address() as any).port;const file=path.join(root,'playlist.m3u8');await fs.writeFile(file,`#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:1\n#EXT-X-MEDIA-SEQUENCE:0\n#EXTINF:1,\nhttp://127.0.0.1:${port}/segment.ts\n#EXT-X-ENDLIST\n`);await assert.rejects(()=>inspectMedia(file,{workDir:root,signal:AbortSignal.timeout(5000)}));assert.equal(hits,0,'Probe must reject playlist before opening any URL');}finally{await new Promise<void>(resolve=>server.close(()=>resolve()));await fs.rm(root,{recursive:true,force:true});}
});
