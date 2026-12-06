const fs=require('node:fs/promises'),path=require('node:path'),sharp=require('/app/node_modules/sharp');
const {ffmpeg}=require('/app/dist/src/process'),{storage,storageBase}=require('/app/dist/src/storage');
async function exists(p){try{await fs.access(p);return true;}catch{return false;}}
async function main(){
 const jobId='phase1-synthetic-fixtures-v1';
 const {directory}=await storage({operation:'reserve',jobId,bytes:1024**3});
 const dir=path.join(directory,'outputs');await fs.mkdir(dir,{recursive:true});
 const videos=[],photos=[],files=[];
 for(let i=0;i<5;i++){
  const name=`video-${i+1}.mp4`,file=path.join(dir,name),fps=[30,25,30,30,60][i];
  const size=i===0?'720x1280':i===2?'640x1120':'1280x720';
  if(!await exists(file)){
   const args=['-f','lavfi','-i',`testsrc2=size=${size}:rate=${fps}`];
   if(i!==4)args.push('-f','lavfi','-i',`sine=frequency=${220+100*i}:sample_rate=48000`);
   args.push('-t','8','-vf',`hue=h=${i*35},drawtext=text=STT-SYNTHETIC-${i+1}:fontsize=32:fontcolor=white:x=20:y=20`);
   if(i===2)args.push('-c:v','libx265','-preset','ultrafast','-x265-params','pools=1:frame-threads=1','-tag:v','hvc1');
   else args.push('-c:v','libx264','-preset','veryfast');
   args.push('-threads','2','-b:v','1200k','-pix_fmt','yuv420p');
   if(i!==4)args.push('-af','volume=0.05','-c:a','aac','-ac','2');
   args.push('-movflags','+faststart',file);await ffmpeg(args);
   if(i===3){const rotated=path.join(dir,'rotation-temp.mp4');await ffmpeg(['-i',file,'-c','copy','-metadata:s:v:0','rotate=90',rotated]);await fs.rename(rotated,file);}
  }
  videos.push('library/phase1-synthetic-fixtures/'+name);files.push(name);
 }
 for(let i=0;i<5;i++){
  const name=`photo-${i+1}.jpg`,file=path.join(dir,name),width= i%2?1800:1200,height=i%2?1000:1600;
  if(!await exists(file)){
   const svg=Buffer.from(`<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="hsl(${i*60},45%,65%)"/><circle cx="50%" cy="45%" r="300" fill="hsl(${i*60+120},40%,40%)"/><text x="70" y="150" font-size="70" fill="white">STT SYNTHETIC PHOTO ${i+1}</text></svg>`);
   await sharp(svg).jpeg({quality:90}).withMetadata({orientation:[1,6,3,8,1][i]}).toFile(file);
  }
  photos.push('library/phase1-synthetic-fixtures/'+name);files.push(name);
 }
 const invalid='invalid.mp4';if(!await exists(path.join(dir,invalid)))await fs.writeFile(path.join(dir,invalid),'intentionally invalid synthetic media');files.push(invalid);
 for(const name of files){console.log(JSON.stringify({stage:'upload-fixture',file:name}));await storage({operation:'upload',jobId,local:'outputs/'+name,remote:'library/phase1-synthetic-fixtures/'+name});}
 const timeline={schemaVersion:'1.0',projectId:'phase-1-demo',title:'STT Social — synthetic travel demo',output:{format:'reel',width:1080,height:1920,fps:30,codec:'h264',container:'mp4',fit:'cover',videoBitrate:'8M'},timeline:videos.map((p,i)=>({id:'clip-'+(i+1),source:{provider:'mega',path:p},start:0.5,end:6.9,speed:1,transition:{type:i?'crossfade':'cut',duration:i?.5:0}})),colorGrading:{preset:'warm_cinematic',intensity:.6},audio:{ambientVolume:.8,musicVolume:.25,normalize:true},overlays:[{type:'text',text:'STT Social — Fase 1\nMídia sintética de validação',start:0,end:3,position:'bottom-center'}],render:{provider:'auto',fallback:true,cpuPreset:'veryfast',crf:20}};
 await fs.mkdir(storageBase+'/state/examples',{recursive:true});
 await fs.writeFile(storageBase+'/state/examples/demo.timeline.json',JSON.stringify(timeline,null,2));
 await fs.writeFile(storageBase+'/state/examples/demo.carousel.json',JSON.stringify({sources:photos,options:{height:1350,fit:'contain',quality:90},outputPrefix:'rendered/carousels/phase-1-demo'},null,2));
 await fs.writeFile(storageBase+'/state/phase1-fixtures.json',JSON.stringify({jobId,videos,photos,invalid:'library/phase1-synthetic-fixtures/invalid.mp4'}));
 await storage({operation:'cleanup',jobId,files:files.map(name=>'outputs/'+name)});
 await storage({operation:'release',jobId});
 console.log(JSON.stringify({stage:'fixtures-ready',videos,photos}));
}
main().catch(error=>{console.error(error);process.exit(1);});
