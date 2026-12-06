import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {db} from '../src/db';
import {createDiscovery,editorialQueue,enqueueCatalog} from '../src/editorial-queue';
import {queue} from '../src/queue';
import {publicationQueue} from '../src/publication-queue';
void editorialQueue.close();void queue.close();void publicationQueue.close();after(()=>db.end());

test('durable manual discovery accepts retrospective imports and preserves archive exclusion',async()=>{
 const oldQuery=db.query,oldGet=editorialQueue.getJob,oldAdd=editorialQueue.add;
 let status='RETROSPECTIVE',inserted=0,enqueued=0;
 const id=randomUUID();
 (db as any).query=async(sql:string,args:any[])=>{
  if(sql.startsWith('SELECT id FROM editorial_projects')){
   const accepted=sql.includes("status='ACTIVE'")?status==='ACTIVE':sql.includes("status<>'ARCHIVED'")?status!=='ARCHIVED':false;
   return {rows:accepted?[{id:'past-trip'}]:[],rowCount:accepted?1:0};
  }
  if(sql.startsWith('INSERT INTO editorial_discoveries')){
   inserted++;assert.equal(args[0],id);assert.equal(args[1],'past-trip');assert.deepEqual(JSON.parse(args[2]),['library/old-trip.mp4']);assert.equal(args[3],true);
   return {rows:[],rowCount:1};
  }
  throw Error('Unexpected database query');
 };
 (editorialQueue as any).getJob=async()=>null;
 (editorialQueue as any).add=async(name:string,data:any,options:any)=>{enqueued++;assert.equal(name,'discover');assert.equal(data.id,id);assert.equal(options.jobId,'discover-'+id);return {};};
 try{
  const result=await createDiscovery('past-trip',['library/old-trip.mp4'],true,id);
  assert.equal(result.id,id);assert.equal(result.status,'PENDING');assert.equal(inserted,1);assert.equal(enqueued,1);
  status='ARCHIVED';await assert.rejects(()=>createDiscovery('past-trip',['library/old-trip.mp4'],true,id),/PROJECT_NOT_FOUND/);
  assert.equal(inserted,1);assert.equal(enqueued,1);
 }finally{db.query=oldQuery;editorialQueue.getJob=oldGet;editorialQueue.add=oldAdd;}
});

test('technical-only catalog jobs persist the no-AI choice in the queue',async()=>{
 const oldGet=editorialQueue.getJob,oldAdd=editorialQueue.add;
 (editorialQueue as any).getJob=async()=>null;
 (editorialQueue as any).add=async(name:string,data:any)=>{assert.equal(name,'catalog');assert.deepEqual(data,{id:'fixture',force:false,analyze:false});return{};};
 try{await enqueueCatalog('fixture',false,false);}finally{editorialQueue.getJob=oldGet;editorialQueue.add=oldAdd;}
});
