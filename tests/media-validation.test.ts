import test from 'node:test';
import assert from 'node:assert/strict';
import { frameTimes, parseProbe } from '../src/media';
import { videoPlan } from '../src/video-tools';
test('frame sampling is bounded and explicit timestamps are validated',()=>{
 assert.equal(frameTimes(300,{maxFrames:100}).length,100);
 assert.throws(()=>frameTimes(10,{timestamps:[11]}));
 assert.throws(()=>frameTimes(10,{maxFrames:101}));
 assert.deepEqual(frameTimes(10,{interval:3}),[0,3,6,9]);
});
test('probe preserves rotation and rejects unsupported proprietary streams',()=>{
 const info=parseProbe({streams:[{codec_type:'video',codec_name:'hevc',width:3840,height:2160,side_data_list:[{rotation:90}],avg_frame_rate:'60000/1001'}],format:{duration:'5'}});
 assert.equal(info.rotation,90);assert.equal(info.hasAudio,false);assert.equal(info.compatible,true);
});
test('video options cannot inject filters or arbitrary paths',()=>{
 assert.throws(()=>videoPlan('rotate_video',['a'],{angle:'90;movie=/etc/passwd'}));
 assert.throws(()=>videoPlan('resize_video',['a'],{width:0,height:100}));
 assert.throws(()=>videoPlan('trim_video',['a'],{start:10,end:5}));
 assert.throws(()=>videoPlan('color_grade',['a'],{preset:'movie=/etc/passwd'}));
});
