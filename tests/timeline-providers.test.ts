import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compileTimeline,compileIntelFastPath,isHardwareAvailabilityError,selectProvider} from '../src/providers';
import {validateTimeline} from '../src/timeline';
import {EngineError} from '../src/contracts';
test('compiler keeps untrusted text out of filters and creates silent clip audio',()=>{
 const t=validateTimeline({schemaVersion:'1.0',projectId:'x',output:{width:1080,height:1920},timeline:[{id:'a',source:{provider:'mega',path:'library/a.mp4'},start:1,end:4}],overlays:[{type:'text',text:"';movie=/etc/passwd;%{pts}",start:0,end:2}]});
 const args=compileTimeline(t,{'library/a.mp4':{path:'/cache/a.mp4',info:{hasAudio:false} as any}},['overlay-0.txt']);
 const filter=args[args.indexOf('-filter_complex')+1];
 assert.ok(filter.includes('anullsrc'));assert.ok(filter.includes('textfile=overlay-0.txt:expansion=none'));assert.ok(!filter.includes('/etc/passwd'));assert.ok(filter.includes('force_original_aspect_ratio=increase'));
});
test('Intel fast path selects only matching square-pixel SDR clips without CPU video effects',()=>{
 const t=validateTimeline({schemaVersion:'1.0',projectId:'x',output:{width:320,height:180},timeline:[{id:'a',source:{provider:'mega',path:'library/a.mp4'},start:1,end:4}],audio:{normalize:true}});
 const inputs:any={'library/a.mp4':{path:'/cache/a.mp4',info:{rotation:0,width:640,height:360,hasAudio:false,streams:[{codec_type:'video',codec_name:'h264',pix_fmt:'yuv420p',sample_aspect_ratio:'1:1'}]}}};
 const args=compileIntelFastPath(t,inputs);assert.ok(args);assert.ok(args.includes('vaapi'));assert.ok(args.includes('scale_vaapi=w=320:h=180:format=nv12:out_color_matrix=bt709:out_color_primaries=bt709:out_color_transfer=bt709:out_range=limited'));assert.ok(args.includes('0:v:0'));assert.ok(args.join(' ').includes('anullsrc'));assert.ok(!args.join(' ').includes('hwupload'));
 for(const flag of ['-color_primaries','-color_trc','-colorspace'])assert.ok(!args.includes(flag),'Global color flags force a software conversion after hardware scale');
 for(const mutate of [(x:any)=>x.timeline[0].speed=2,(x:any)=>x.output.width=180,(x:any)=>x.overlays=[{type:'text'}],(x:any)=>x.colorGrading.preset='warm_cinematic']){const x=structuredClone(t);mutate(x);assert.equal(compileIntelFastPath(x,inputs),undefined);}
 for(const change of [{rotation:90},{streams:[{codec_type:'video',codec_name:'hevc',pix_fmt:'yuv420p10le',sample_aspect_ratio:'1:1'}]},{streams:[{codec_type:'video',codec_name:'h264',pix_fmt:'yuv420p',sample_aspect_ratio:'4:3'}]},{streams:[{codec_type:'video',codec_name:'h264',pix_fmt:'yuv420p',sample_aspect_ratio:'1:1',color_transfer:'smpte2084'}]}]){const x=structuredClone(inputs);Object.assign(x['library/a.mp4'].info,change);assert.equal(compileIntelFastPath(t,x),undefined);}
});
test('hardware fallback classification excludes broken media and filter graphs',()=>{
 assert.equal(isHardwareAvailabilityError(new EngineError('PROCESS_FAILED','No VA display found for device /dev/dri/renderD128')),true);
 for(const message of ['Invalid data found when processing input','Error reinitializing filters: Invalid argument','No such filter: xfade','Impossible to convert between the formats supported by the filter'])assert.equal(isHardwareAvailabilityError(new EngineError('PROCESS_FAILED',message)),false);
 assert.equal(isHardwareAvailabilityError(new EngineError('CANCELLED','No VA display found')),false);
});
test('selection honors explicit CPU and hardware fallback policy',async()=>{
 const provider=(name:'cpu'|'intel_vaapi',available:boolean)=>({name,isAvailable:async()=>available} as any);
 const cpu=provider('cpu',true),intel=provider('intel_vaapi',false);
 assert.equal((await selectProvider('cpu',false,intel,cpu)).name,'cpu');
 assert.equal((await selectProvider('auto',true,intel,cpu)).name,'cpu');
 await assert.rejects(()=>selectProvider('intel_vaapi',false,intel,cpu),(e:any)=>e.code==='HARDWARE_UNAVAILABLE');
});
