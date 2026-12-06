import {test} from 'node:test';
import assert from 'node:assert/strict';
import {money} from '../lib/client.ts';
test('unknown monetary values remain unknown instead of becoming zero',()=>{
  for(const value of [null,undefined,'',' ',NaN,Infinity,'unavailable',false,{}])assert.equal(money(value),'—');
  assert.notEqual(money(0),'—');
  assert.equal(money('0.0123'),money(0.0123));
});
