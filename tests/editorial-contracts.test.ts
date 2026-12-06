import test from 'node:test';import assert from 'node:assert/strict';
import {runRequestSchema,projectSchema,editorialPlanSchema,defaultProfile,compileEditorialTimeline,checkToolPermission,validateEditorialSelection} from '../src/editorial-contracts';
test('reels may choose distinct segments from one video but never duplicate an identical segment or photo',()=>{
 const segments=[{mediaId:'a',start:0,end:3},{mediaId:'a',start:5,end:8}];assert.doesNotThrow(()=>validateEditorialSelection('REEL',segments,['a']));assert.throws(()=>validateEditorialSelection('REEL',[segments[0],segments[0]],['a']));assert.throws(()=>validateEditorialSelection('CAROUSEL',segments,['a']));assert.throws(()=>validateEditorialSelection('REEL',segments,['different']));
});
test('editorial requests bound limits, forbid privileged tools and preserve unknown locations',()=>{
 assert.throws(()=>runRequestSchema.parse({projectId:'x',goal:'a',type:'SHELL'}));
 assert.throws(()=>projectSchema.parse({name:'Trip',folders:['../../other-service']}));
 for(const name of ['shell','approve_publication','resume_publishing','set_budget','read_credentials','delete_original'])assert.throws(()=>checkToolPermission(name));
 assert.equal(checkToolPermission('search_media'),'search_media');assert.equal(defaultProfile.language,'pt-BR');
 assert.throws(()=>editorialPlanSchema.parse({title:'Invented',selected:[]}));
});
test('timeline uses exact selected IDs/timestamps, rejects unknown sources and unlicensed music',()=>{
 const media=[{id:'a',remote_path:'library/demo/a.mp4',type:'VIDEO',metadata:{duration:8},sha256:'a'.repeat(64)},{id:'b',remote_path:'library/demo/b.mp4',type:'VIDEO',metadata:{duration:8},sha256:'b'.repeat(64)}];
 const plan:any={title:'Test',selected:[{mediaId:'a',start:0,end:6,role:'OPENING'},{mediaId:'b',start:0,end:6,role:'ENDING'}],preset:'minimal',caption:'Test',hashtags:[],musicAssetId:null};
 const timeline=compileEditorialTimeline('trip',plan,media);assert.equal(timeline.timeline.length,2);assert.equal(timeline.timeline[0].source.path,media[0].remote_path);assert.equal(timeline.audio.ambientVolume,1);
 assert.throws(()=>compileEditorialTimeline('trip',{...plan,selected:[{mediaId:'unknown',start:0,end:6}]},media));
 assert.throws(()=>compileEditorialTimeline('trip',{...plan,selected:[{mediaId:'a',start:0,end:99}]},media));
 assert.throws(()=>compileEditorialTimeline('trip',{...plan,musicAssetId:'not-licensed'},media));
});
