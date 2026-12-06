import test,{after,mock} from 'node:test';import assert from 'node:assert/strict';
import {db} from '../src/db';import {discoverMedia} from '../src/editorial-catalog';
after(()=>db.end());
test('retrospective projects accept explicit imports while archived projects reject them',async()=>{
 let status='RETROSPECTIVE',inserted=0;const query=db.query,connect=db.connect;
 (db as any).query=async(sql:string,args:any[])=>{assert.match(sql,/SELECT \* FROM editorial_projects/);const accepted=sql.includes('status<>$2')?status!==args[1]:status===args[1];return{rows:accepted?[{id:'past-trip',status,folders:['library/past']}]:[],rowCount:accepted?1:0};};
 (db as any).connect=async()=>({query:async(sql:string)=>{if(sql.startsWith('INSERT INTO editorial_media'))inserted++;return{rows:[],rowCount:0};},release(){}});
 mock.method(require('../src/storage'),'storage',async()=>({'library/past/photo.jpg':{Size:1234,ModTime:'2020-01-01T00:00:00Z'}}));
 try{const result=await discoverMedia('past-trip',['library/past/photo.jpg'],{manual:true});assert.equal(result.discovered,1);assert.equal(inserted,1);status='ARCHIVED';await assert.rejects(()=>discoverMedia('past-trip',['library/past/photo.jpg'],{manual:true}),/PROJECT_NOT_FOUND/);assert.equal(inserted,1);}
 finally{db.query=query;db.connect=connect;mock.restoreAll();}
});
