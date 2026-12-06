import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateTimeline, timelineDuration, executionPlan } from '../src/timeline';
const sample=()=>({schemaVersion:'1.0',projectId:'demo',title:'Demo',output:{width:1080,height:1920,fps:30},timeline:[{id:'a',source:{provider:'mega',path:'library/a.mp4'},start:0,end:6,transition:{type:'cut',duration:0}},{id:'b',source:{provider:'mega',path:'library/b.mp4'},start:0,end:6,speed:2,transition:{type:'crossfade',duration:.5}}]});
test('duration accounts for speed and incoming crossfade',()=>{const t=validateTimeline(sample());assert.equal(timelineDuration(t),8.5);assert.equal(executionPlan(t).duration,8.5);});
test('rejects traversal, first crossfade, excessive transitions and extra command fields',()=>{
 for(const mutate of [(x:any)=>x.timeline[0].source.path='../a.mp4',(x:any)=>x.timeline[0].transition={type:'crossfade',duration:.5},(x:any)=>x.timeline[1].transition.duration=3,(x:any)=>x.output.filter='movie=/etc/passwd']){const x=sample();mutate(x);assert.throws(()=>validateTimeline(x));}
});
test('rejects odd dimensions, bad overlays and unsupported versions',()=>{for(const mutate of [(x:any)=>x.output.width=1079,(x:any)=>x.schemaVersion='2.0',(x:any)=>x.overlays=[{type:'text',text:'Hello',start:0,end:100,position:'bottom-center'}]]){const x=sample();mutate(x);assert.throws(()=>validateTimeline(x));}});
test('rejects crossing adjacent fades',()=>{const x:any=sample();x.timeline[0].end=5;x.timeline[1].end=3;x.timeline[1].speed=1;x.timeline[1].transition.duration=2;x.timeline.push({...x.timeline[0],id:'c',transition:{type:'crossfade',duration:1.5}});assert.throws(()=>validateTimeline(x));});
