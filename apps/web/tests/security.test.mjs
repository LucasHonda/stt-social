import {test} from 'node:test';
import assert from 'node:assert/strict';

// Run against the web service, never the private API. No real credentials required.
const base=process.env.WEB_TEST_URL||'http://127.0.0.1:3190';
for(const [method,path,origin,status] of [
  ['GET','/api/auth/session',null,401],
  ['GET','/api/editorial/overview',null,401],
  ['GET','/api/editorial/media/00000000-0000-4000-8000-000000000000/preview',null,401],
  ['GET','/api/admin/docker',null,401],
  ['POST','/api/auth/login','https://unexpected.example',403],
  ['POST','/api/editorial/settings','https://unexpected.example',403],
])test(`${method} ${path} rejects unauthorized access`,async()=>{
  const response=await fetch(base+path,{method,headers:{...(origin?{origin}:{}),...(method==='POST'?{'content-type':'application/json'}:{})},...(method==='POST'?{body:JSON.stringify({password:'synthetic-only'})}:{})});
  assert.equal(response.status,status);
  assert.match(response.headers.get('cache-control')||'',/no-store/);
  const body=await response.json();
  assert.match(body.correlationId,/^[a-f0-9-]{36}$/);
  assert.equal(typeof body.error.message,'string');
  assert.equal(response.headers.get('set-cookie'),null);
  assert.equal(Object.hasOwn(body,'csrf'),false);
});
