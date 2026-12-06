import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createServer,request} from 'node:http';
import {createMediaDelivery} from '../src/media-delivery';
import {validateArtifactMedia,describeArtifacts,prepareVideoTransport,validateVideoContainer,artifactHash} from '../src/publication-artifacts';
import {db} from '../src/db';
import {ffmpeg,runProcess} from '../src/process';
import {inspectMedia} from '../src/media';

test('real delivery HTTP: hash-only tokens, HEAD, ranges, traversal, expiry, revoke and checksum',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'stt-delivery-')),file=path.join(root,'processing/pub-one/inputs/0.jpg'),data=Buffer.from('test-jpeg-content');
 await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,data);
 let clock=Date.now();const rows:any[]=[];
 const delivery=createMediaDelivery({baseUrl:'https://social.example',cacheRoot:root,now:()=>clock,query:async(sql,args=[])=>{
  if(sql.startsWith('INSERT')){const [token_id,token_hash,publication_id,file_path,sha256,size,content_type,expires_at]=args;rows.push({token_id,token_hash,publication_id,file_path,sha256,size,content_type,expires_at,revoked:false});}
  if(sql.startsWith('UPDATE'))for(const row of rows)if(sql.includes('publication_id')?row.publication_id===args[0]:row.expires_at<=args[0])row.revoked=true;
  return {rows:sql.startsWith('SELECT')?rows.filter(r=>r.token_hash===args[0]&&!r.revoked&&r.expires_at>args[1]):[]};
 }});
 const server=createServer((req,res)=>{void delivery.serveDelivery(req,res).then(handled=>{if(!handled){res.writeHead(404);res.end();}});});
 await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve));
 const port=(server.address() as {port:number}).port;
 const get=(route:string,method='GET',range?:string)=>new Promise<{status:number;headers:any;body:string}>((resolve,reject)=>{const req=request({hostname:'127.0.0.1',port,path:route,method,headers:range?{Range:range}:{}},res=>{let body='';res.on('data',b=>body+=b);res.on('end',()=>resolve({status:res.statusCode!,headers:res.headers,body}));});req.on('error',reject);req.end();});
 const artifact={path:file,sha256:createHash('sha256').update(data).digest('hex'),size:data.length};
 try{
  const issued=await delivery.issueDelivery('one',artifact,5),route=new URL(issued.url).pathname;
  assert.equal(rows[0].token_hash.includes(route.split('/').at(-1)),false);
  assert.equal((await get(route)).body,data.toString());assert.equal((await get(route)).body,data.toString(),'downloads are reusable');
  const head=await get(route,'HEAD');assert.equal(head.status,200);assert.equal(head.body,'');assert.equal(head.headers['content-length'],String(data.length));assert.equal(head.headers['content-type'],'image/jpeg');
  const partial=await get(route,'GET','bytes=2-5');assert.equal(partial.status,206);assert.equal(partial.body,data.subarray(2,6).toString());assert.equal(partial.headers['content-range'],`bytes 2-5/${data.length}`);
  assert.equal((await get(route,'GET','bytes=-3')).body,data.subarray(-3).toString());
  for(const range of ['bytes=100-','bytes=0-2,4-6','bytes=-0','bytes=5-2'])assert.equal((await get(route,'GET',range)).status,416);
  for(const invalid of ['/media-delivery/../secret','/media-delivery/%2e%2e/secret',route+'?secret=x',route+'/more'])assert.equal((await get(invalid)).status,404);
  assert.equal((await get(route,'POST')).status,405);
  await assert.rejects(delivery.issueDelivery('one',artifact,86401));
  await assert.rejects(delivery.issueDelivery('other',artifact));
  await fs.writeFile(file,Buffer.alloc(data.length,1));assert.equal((await get(route)).status,404);await fs.writeFile(file,data);
  clock+=6000;assert.equal((await get(route)).status,404);await delivery.cleanupDeliveries();assert.equal(rows[0].revoked,true);
  const next=await delivery.issueDelivery('one',artifact);await delivery.revokeDeliveries('one');assert.equal((await get(new URL(next.url).pathname)).status,404);
  const unavailable=createMediaDelivery({query:async()=>({rows:[]}),baseUrl:'http://unsafe.example',cacheRoot:root});await assert.rejects(unavailable.issueDelivery('one',artifact),/HTTPS/);
 }finally{await new Promise<void>((resolve,reject)=>server.close(e=>e?reject(e):resolve()));await fs.rm(root,{recursive:true,force:true});}
});

test('explicit edit-list transport remux preserves source and encoded video/audio packets',async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'stt-remux-')),prior=process.env.CACHE_ROOT;
 process.env.CACHE_ROOT=root;
 const directory=path.join(root,'processing/pub-remux'),file=path.join(directory,'inputs/source.mp4');
 await fs.mkdir(path.dirname(file),{recursive:true});
 try{
  await ffmpeg(['-f','lavfi','-i','color=c=blue:s=320x480:r=30:d=3','-f','lavfi','-i','sine=frequency=440:sample_rate=48000:duration=3','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-b:a','128k','-movflags','+faststart','-use_editlist','1','-shortest',file]);
  const sourceHash=await artifactHash(file),size=(await fs.stat(file)).size,info=await inspectMedia(file,{workDir:directory});
  const artifact={path:file,remote:'rendered/reels/test/reel.mp4',sha256:sourceHash,size,info};
  await assert.rejects(validateVideoContainer(file),(e:any)=>e.code==='ARTIFACT_EDIT_LISTS');
  await assert.rejects(prepareVideoTransport(artifact,{type:'REEL',media:[]},directory,'pub-remux'),/explicit options.transportRemux/);
  const result=await prepareVideoTransport(artifact,{type:'REEL',media:[],options:{transportRemux:true}},directory,'pub-remux');
  assert.equal(result.sourceSha256,sourceHash);assert.equal(result.sourceSize,size);assert.equal(result.transport?.operation,'lossless_remux');assert.equal(await artifactHash(file),sourceHash);assert.notEqual(result.sha256,sourceHash);await validateVideoContainer(result.path);
  const encoded=async(input:string)=>(await runProcess('ffmpeg',['-v','error','-i',input,'-map','0:v:0','-map','0:a?','-c','copy','-f','streamhash','-hash','sha256','-'])).stdout;
  assert.equal(await encoded(result.path),await encoded(file),'encoded packet content remains identical');
  const delivery=createMediaDelivery({baseUrl:'https://social.example',cacheRoot:root,query:async()=>({rows:[]})});
  assert.match((await delivery.issueDelivery('remux',result)).url,/\/media-delivery\/[A-Za-z0-9_-]{43}$/);
  const unsafe=path.join(directory,'scratch/arbitrary.mp4');await fs.copyFile(result.path,unsafe);
  await assert.rejects(delivery.issueDelivery('remux',{...result,path:unsafe}),/prepared publication media/);
  const corrupt=path.join(directory,'inputs/corrupt.mp4');await fs.writeFile(corrupt,'invalid');
  await assert.rejects(prepareVideoTransport({...artifact,path:corrupt},{type:'REEL',media:[],options:{transportRemux:true}},directory,'pub-remux'),(e:any)=>e.code==='INVALID_ARTIFACT');
 }finally{if(prior===undefined)delete process.env.CACHE_ROOT;else process.env.CACHE_ROOT=prior;await fs.rm(root,{recursive:true,force:true});}
});

test('publication artifacts reject original library media and invalid Instagram properties',async()=>{
 await assert.rejects(describeArtifacts({type:'PHOTO',media:[{provider:'mega',path:'library/original.jpg'}]}),/final rendered/);
 const artifact={remote:'rendered/a/image.jpg',path:'/unused',sha256:'a'.repeat(64),size:100,info:{type:'image',integrity:true,compatible:true,format:'jpeg',width:1080,height:1350}};
 assert.doesNotThrow(()=>validateArtifactMedia('PHOTO',artifact));
 assert.throws(()=>validateArtifactMedia('PHOTO',{...artifact,size:8_000_001}));
 assert.throws(()=>validateArtifactMedia('PHOTO',{...artifact,info:{...artifact.info,format:'png'}}));
 assert.throws(()=>validateArtifactMedia('PHOTO',{...artifact,info:{...artifact.info,metadata:{hasExif:true}}}),/EXIF/);
 assert.throws(()=>validateArtifactMedia('PHOTO',{...artifact,info:{...artifact.info,width:100}}));
 assert.throws(()=>validateArtifactMedia('REEL',artifact));
 assert.doesNotThrow(()=>validateArtifactMedia('REEL',{...artifact,info:{...artifact.info,height:1920}},true));
 const query=db.query;
 try{
  db.query=(async()=>({rows:[]})) as any;
  const media=Array.from({length:20},(_,i)=>({provider:'mega',path:`rendered/demo/${i}.jpg`}));
  await assert.rejects(describeArtifacts({type:'CAROUSEL',media}),/completed media job/,'20 items pass count validation');
  await assert.rejects(describeArtifacts({type:'CAROUSEL',media:[...media,media[0]]}),/Invalid media count/);
  db.query=(async()=>({rows:[{id:'00000000-0000-0000-0000-000000000000',result:{outputs:[{remote:'rendered/demo/0.jpg',sha256:'a'.repeat(64),bytes:100}]}}]})) as any;
  await assert.rejects(describeArtifacts({type:'PHOTO',media:[{...media[0],sha256:'b'.repeat(64)}]}),/approved source checksum/);
 }finally{db.query=query;}
});

