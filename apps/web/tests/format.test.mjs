import {test} from 'node:test';
import assert from 'node:assert/strict';
import {money} from '../lib/client.ts';
test('unknown monetary values remain unknown instead of becoming zero',()=>{
  for(const value of [null,undefined,'',' ',NaN,Infinity,'unavailable',false,{}])assert.equal(money(value),'—');
  assert.notEqual(money(0),'—');
  assert.equal(money('0.0123'),money(0.0123));
});
import {publicationView} from '../lib/client.ts';
test('publication preview maps flat API fields and follows durable job state',()=>{
 const preview={id:'p',version:2,planHash:'hash',status:'APPROVED',accountId:'ig-1',type:'PHOTO',caption:'Praça',media:[],approved:true};
 const view=publicationView(preview,{id:'p',version:2,status:'PUBLISHED',plan_hash:'hash',plan:{accountId:'ig-1',type:'PHOTO',caption:'Praça'},result:{remoteMediaId:'actual-id'}});
 assert.equal(view.plan.accountId,'ig-1');assert.equal(view.plan.caption,'Praça');assert.equal(view.status,'PUBLISHED');assert.equal(view.canPublish,false);
 assert.equal(publicationView(preview).canPublish,true);
 assert.equal(publicationView(preview,{id:'p',version:3,status:'DRAFT',plan_hash:'changed',plan:{accountId:'ig-1'}}).approved,false);
 assert.equal(publicationView(preview,{id:'another',status:'PUBLISHED'}).status,'APPROVED');
});
import {livePhotoChoices,replaceLivePhotoSelection} from '../lib/client.ts';
test('Live Photo choice keeps one selected capture and leaves ordinary videos available',()=>{
 const still={id:'photo',type:'IMAGE',metadata:{livePhoto:{contentIdentifier:'verified'}},live_photo_companions:[{id:'motion',type:'VIDEO',status:'READY'}]};
 assert.deepEqual(livePhotoChoices(still).map(x=>x.id),['photo','motion']);
 assert.deepEqual(livePhotoChoices({id:'ordinary',type:'VIDEO'}),[]);
 assert.deepEqual(replaceLivePhotoSelection(['other','photo'],'photo','motion'),['other','motion']);
 assert.deepEqual(replaceLivePhotoSelection(['other'],'photo','motion'),['other']);
 assert.deepEqual(replaceLivePhotoSelection(['photo','motion'],'photo','motion'),['motion']);
});

import {mediaWorkflow} from '../lib/client.ts';
test('preview queue and visual AI status remain independent and honest',()=>{
 assert.equal(mediaWorkflow({status:'DISCOVERED'}).preview,'Na fila de preview');
 assert.equal(mediaWorkflow({status:'IMPORTING'}).preview,'Baixando original');
 assert.equal(mediaWorkflow({status:'INSPECTING'}).preview,'Gerando preview');
 const ready=mediaWorkflow({status:'REQUIRES_REVIEW',thumbnail_remote:'derived.jpg',metadata:{analysisStatus:'PENDING_AI'}});
 assert.equal(ready.preview,'Preview pronto');assert.equal(ready.ai,'IA não realizada');
 assert.equal(mediaWorkflow({status:'READY',thumbnail_remote:'derived.jpg',metadata:{analysisStatus:'COMPLETE'}}).ai,'IA concluída');
 assert.equal(mediaWorkflow({status:'ANALYZING'}).ai,'Analisando com IA');
 assert.equal(mediaWorkflow({status:'FAILED'}).preview,'Falha no processamento');
});
