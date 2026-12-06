import test from 'node:test';
import assert from 'node:assert/strict';
import { parseJobRequest, requestIdentity } from '../src/job-contracts';
import { safeRelative } from '../src/paths';
test('untrusted paths, unknown operations and output overwrite targets are refused',()=>{
  assert.throws(()=>safeRelative('../secrets'));
  assert.throws(()=>parseJobRequest({type:'tool',tool:'shell',sources:['library/a.mp4']}));
  assert.throws(()=>parseJobRequest({type:'carousel',sources:['../a.jpg']}));
  assert.throws(()=>parseJobRequest({type:'carousel',sources:['library/a.jpg'],outputPrefix:'library/originals'}));
});
test('idempotency is stable across object key order and never conflates different inputs',()=>{
  assert.equal(requestIdentity({a:1,b:2}),requestIdentity({b:2,a:1}));
  assert.notEqual(requestIdentity({a:1}),requestIdentity({a:2}));
});
