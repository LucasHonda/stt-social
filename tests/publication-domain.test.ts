import test from 'node:test';
import assert from 'node:assert/strict';
import {parsePublication,publicationHash,captionText,approvalMatches,scheduleInstant,mayPublish,resolveProvider} from '../src/publication-contracts';
const plan:any={schemaVersion:'1.0',accountId:'instagram-travel',type:'REEL',caption:'  Technical\r\ntest  ',hashtags:['Italia'],media:[{provider:'mega',path:'rendered/reels/demo/reel.mp4'}],publication:{mode:'MANUAL_APPROVAL',scheduledAt:null,timezone:'Europe/Rome'},options:{shareToFeed:true}};
test('publication schema rejects originals, traversal, wrong media/count and autonomous mode',()=>{
 assert.equal(parsePublication(plan).type,'REEL');
 for(const path of ['library/a.mp4','rendered/reels/../secret.mp4','rendered/reels/a\\b.mp4'])assert.throws(()=>parsePublication({...plan,media:[{provider:'mega',path}]}));
 assert.throws(()=>parsePublication({...plan,type:'PHOTO'}));
 assert.throws(()=>parsePublication({...plan,type:'CAROUSEL'}));
 assert.throws(()=>parsePublication({...plan,publication:{...plan.publication,mode:'AUTONOMOUS'}}));
 assert.throws(()=>parsePublication({...plan,hashtags:['bad tag']}));
 assert.throws(()=>parsePublication({...plan,caption:'x'.repeat(2201)}));
});
test('caption normalization and stable identity bind approval to exact version/account/media/options',()=>{
 const p=parsePublication(plan);assert.equal(captionText(p),'Technical\ntest\n\n#Italia');
 assert.equal(publicationHash(p),publicationHash({...p,caption:p.caption}));
 const a={version:1,plan_hash:publicationHash(p),decision:'APPROVED'};
 assert.equal(approvalMatches(a,1,publicationHash(p)),true);
 assert.equal(approvalMatches(a,2,publicationHash(p)),false);
 assert.equal(approvalMatches(a,1,publicationHash({...p,caption:'changed'})),false);
 assert.notEqual(publicationHash(p),publicationHash({...p,accountId:'different'}));
});
test('UTC scheduling requires offset and valid IANA zone; Rome DST offsets are explicit',()=>{
 assert.equal(scheduleInstant('2027-05-10T19:00:00+02:00','Europe/Rome').toISOString(),'2027-05-10T17:00:00.000Z');
 assert.equal(scheduleInstant('2027-01-10T19:00:00+01:00','Europe/Rome').toISOString(),'2027-01-10T18:00:00.000Z');
 assert.throws(()=>scheduleInstant('2027-05-10T19:00:00','Europe/Rome'));
 assert.throws(()=>scheduleInstant('2027-05-10T19:00:00+02:00','Invalid/Zone'));
});
test('kill switch, per account suspension, Test mode and unknown outcomes prohibit publication',()=>{
 const s={mode:'SUPERVISED',enabled:true},a={publishing_enabled:true};
 assert.equal(mayPublish(s,a,'APPROVED',true),true);
 assert.equal(mayPublish({...s,enabled:false},a,'APPROVED',true),false);
 assert.equal(mayPublish({...s,mode:'TEST'},a,'APPROVED',true),false);
 assert.equal(mayPublish(s,{publishing_enabled:false},'APPROVED',true),false);
 assert.equal(mayPublish(s,a,'PUBLICATION_UNKNOWN',true),false);
 assert.equal(mayPublish(s,a,'APPROVED',false),false);
 assert.equal(resolveProvider('instagram'),'instagram');assert.throws(()=>resolveProvider('tiktok'));
});
