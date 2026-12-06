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
 try{const result=await generateRunCaption(id,{generate:async(request:any)=>{calls++;assert.equal(request.task,'caption');assert.match(request.prompt,/Loreto/);return{data:{caption:'Luz de fim de tarde na praça.',hashtags:[]},provider:'fixture'}as any;}});
 assert.equal(result.caption,'Luz de fim de tarde na praça.');assert.equal(result.requiresSave,true);assert.equal(calls,1);
 await assert.rejects(generateRunCaption(id,{generate:async()=>({data:{caption:' ',hashtags:[]},provider:'fixture'}as any)}));
 }finally{EditorialService.prototype.run=run;EditorialService.prototype.project=project;(db as any).query=query;}
});
