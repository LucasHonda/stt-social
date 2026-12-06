import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {generateRunCaption} from '../src/editorial-harness';
import {EditorialService} from '../src/editorial-service';
import {db} from '../src/db';
import {queue} from '../src/queue';import {publicationQueue} from '../src/publication-queue';
void queue.close();void publicationQueue.close();after(()=>db.end());
test('caption generation keeps manual selection and returns a draft without saving or publishing',async()=>{
 const run=EditorialService.prototype.run,project=EditorialService.prototype.project,query=db.query;
 const id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';let calls=0;
 EditorialService.prototype.run=async()=>({id,project_id:'trip',version:1,goal:'Praça em Loreto',request:{manual:true,instructions:''},plan:{selected:[{mediaId:id}]}});
 EditorialService.prototype.project=async()=>({profile:{language:'pt-BR'}});
 (db as any).query=async(sql:string)=>{assert.match(sql,/^SELECT/);return{rows:[{id,type:'IMAGE',status:'READY',metadata:{}}]};};
 try{const result=await generateRunCaption(id,{generate:async(request:any)=>{calls++;assert.equal(request.task,'caption');assert.match(request.prompt,/Loreto/);assert.equal(request.schema.properties.caption.maxLength,300);assert.match(request.prompt,/hashtags/i);return{data:{caption:'Luz de fim de tarde na praça. #Loreto'},provider:'fixture'}as any;}});
 assert.equal(result.caption,'Luz de fim de tarde na praça. #Loreto');assert.equal(result.requiresSave,true);assert.equal(calls,1);
 await assert.rejects(generateRunCaption(id,{generate:async()=>({data:{caption:' '},provider:'fixture'}as any)}));
 const requests:any[]=[];
 const generator=async(request:any)=>{requests.push(request);return{data:{caption:'Uma pausa para sentir a praça. #Loreto'},provider:'fixture'}as any;};
 await generateRunCaption(id,{generate:generator});await generateRunCaption(id,{generate:generator});
 assert.equal(requests[0].sourceHash,requests[1].sourceHash,'ordinary requests may reuse cache');
 const retry={newTry:true,attemptId:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',previousCaption:result.caption};
 await generateRunCaption(id,{generate:generator},retry);await generateRunCaption(id,{generate:generator},retry);
 assert.notEqual(requests[0].sourceHash,requests[2].sourceHash,'new try requires a fresh inference identity');
 assert.equal(requests[2].sourceHash,requests[3].sourceHash,'replayed same attempt remains idempotent');
 assert.match(requests[2].prompt,/alternative/i);assert.ok(requests[2].prompt.includes(result.caption));
 await assert.rejects(generateRunCaption(id,{generate:generator},{newTry:true}));
 await assert.rejects(generateRunCaption(id,{generate:async()=>({data:{caption:'a'.repeat(301)},provider:'fixture'}as any)}));
 }finally{EditorialService.prototype.run=run;EditorialService.prototype.project=project;(db as any).query=query;}
});
