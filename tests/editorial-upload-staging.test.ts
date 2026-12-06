import test,{after,mock} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs/promises';import path from 'node:path';import os from 'node:os';import {Readable} from 'node:stream';
import {receiveUpload} from '../src/editorial-ingestion';import {db} from '../src/db';import {queue} from '../src/queue';import {publicationQueue} from '../src/publication-queue';import {editorialQueue} from '../src/editorial-queue';
void queue.close();void publicationQueue.close();void editorialQueue.close();after(()=>db.end());
test('truncated foreground uploads stay disposable until complete, releasing their cache reservation',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'stt-upload-stage-'));const original=db.query;let inserted=false,released=false;
 (db as any).query=async(sql:string)=>{if(sql.startsWith('INSERT'))inserted=true;return{rows:[{id:'test-project'}],rowCount:1};};
 mock.method(require('../src/storage'),'storage',async(request:any)=>{if(request.operation==='reserve')return{directory:root};assert.equal(request.operation,'cleanup-retained');const source=path.join(root,'inputs','file.jpg');const partial=path.join(root,'scratch','receiving.jpg');await fs.rm(partial,{force:true});released=!(await fs.stat(source).catch(()=>null));return{released,retained:released?[]:['inputs/file.jpg']};});
 try{const req=Object.assign(Readable.from([Buffer.from('12345')]),{headers:{'x-upload-size':'10'}});await assert.rejects(()=>receiveUpload(req,'test-project','photo.jpg'),/File size differs/);assert.equal(inserted,false);assert.equal(released,true,'an incomplete unaccepted upload must not retain an untracked inputs file');}
 finally{db.query=original;mock.restoreAll();await fs.rm(root,{recursive:true,force:true});}
});
