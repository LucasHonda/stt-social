import test from 'node:test';
import assert from 'node:assert/strict';
import {publicationToolSchemas,parsePublicationTool} from '../src/publication-tools';
test('every publication tool has a strict input contract; no unknown or unconfirmed operation',()=>{
 assert.equal(Object.keys(publicationToolSchemas).length,23);
 assert.throws(()=>parsePublicationTool('shell',{command:'echo bad'}));
 for(const tool of ['publish_photo','publish_reel','publish_carousel','approve_publication','schedule_publication','reschedule_publication']){
  assert.throws(()=>parsePublicationTool(tool,{id:'00000000-0000-4000-8000-000000000001',confirm:false,version:1,planHash:'a'.repeat(64)}));
 }
 assert.throws(()=>parsePublicationTool('get_instagram_profile',{accountId:'../secrets'}));
 assert.throws(()=>parsePublicationTool('pause_publishing',{arbitrary:'ignored'}));
 assert.deepEqual(parsePublicationTool('list_published_content',{}),{limit:20,offset:0});
 assert.throws(()=>parsePublicationTool('list_published_content',{limit:1000000}));
});
