import {test} from 'node:test';
import assert from 'node:assert/strict';
import {money} from '../lib/client.ts';
test('unknown monetary values remain unknown instead of becoming zero',()=>{
  for(const value of [null,undefined,'',' ',NaN,Infinity,'unavailable',false,{}])assert.equal(money(value),'â€”');
  assert.notEqual(money(0),'â€”');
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
