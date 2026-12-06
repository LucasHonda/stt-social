const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const{db}=require('/app/dist/src/db'),{getMedia,listMedia}=require('/app/dist/src/editorial-catalog');
(async()=>{const client=await db.connect(),original=db.query,p1='iphone-test-'+randomUUID(),p2='iphone-test-'+randomUUID(),identifier=randomUUID();let passed=0;
try{await client.query('BEGIN');await client.query('INSERT INTO editorial_projects(id,name)VALUES($1,$2),($3,$2)',[p1,'Transactional iPhone fixture',p2]);
 const photo=randomUUID(),motion=randomUUID(),rows=[{id:photo,project:p1,type:'IMAGE',name:'photo.heic',identifier},{id:motion,project:p1,type:'VIDEO',name:'different-name.mov',identifier},{id:randomUUID(),project:p1,type:'VIDEO',name:'photo.mov',identifier:null},{id:randomUUID(),project:p1,type:'VIDEO',name:'other.mov',identifier:randomUUID()},{id:randomUUID(),project:p2,type:'VIDEO',name:'cross-project.mov',identifier}];
 for(const r of rows)await client.query('INSERT INTO editorial_media(id,project_id,remote_path,name,type,size,source_fingerprint,stable_count,status,metadata)VALUES($1,$2,$3,$4,$5,1,$6,2,$7,$8)',[r.id,r.project,'library/fixtures/'+r.id+'/'+r.name,r.name,r.type,'f'.repeat(64),'READY',r.identifier?{livePhoto:{contentIdentifier:r.identifier}}:{}]);
 db.query=(sql,args)=>client.query(sql,args);
 const a=await getMedia(photo);assert.deepEqual(a.live_photo_companions.map(x=>x.id),[motion]);passed++;
 const b=await getMedia(motion);assert.deepEqual(b.live_photo_companions.map(x=>x.id),[photo]);passed++;
 const listed=await listMedia({projectId:p1});assert.equal(listed.items.length,4);assert.equal(listed.items.find(x=>x.id===photo).live_photo_companions[0].id,motion);passed++;
 const unpaired=await getMedia(rows[2].id);assert.deepEqual(unpaired.live_photo_companions,[]);passed++;
 const cross=await getMedia(rows[4].id);assert.deepEqual(cross.live_photo_companions,[]);passed++;
}finally{db.query=original;await client.query('ROLLBACK');client.release();await db.end();}
console.log(JSON.stringify({passed,changesRolledBack:true,externalCalls:false}));})().catch(()=>{console.error('IPHONE_CATALOG_INTEGRATION_FAILED');process.exitCode=1;});
