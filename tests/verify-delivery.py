import pathlib,json,subprocess,sys,os,fcntl,hashlib
BASE=pathlib.Path('/data/apps/stt-social');sys.path.insert(0,str(BASE/'scripts'))
from storage import Toolkit
def bridge(payload):
 p=subprocess.run(['python3',str(BASE/'scripts/media-storage.py')],input=json.dumps(payload),text=True,capture_output=True,timeout=120);assert p.returncode==0,p.stderr;return json.loads(p.stdout)
job='phase1-delivery-proof';record=json.loads((BASE/'tests/phase1-e2e.json').read_text())['carousel'];expected={o['name']:o for o in record['outputs']}
root=pathlib.Path(bridge({'operation':'reserve','jobId':job,'bytes':64*1024**2})['directory']);folder=root/'scratch';folder.mkdir(exist_ok=True)
tool=Toolkit();os.environ['STT_STORAGE_JOB_ID']=job
with (BASE/'config/toolkit.lock').open('a')as lock:
 fcntl.flock(lock,fcntl.LOCK_EX);tool.capacity(sum(o['bytes']for o in expected.values()));tool.run('copy',tool.remote('rendered/carousels/phase-1-demo'),folder,'--immutable')
assert {p.name for p in folder.iterdir()}==set(expected)
for name,value in expected.items():assert hashlib.sha256((folder/name).read_bytes()).hexdigest()==value['sha256']
program=r'''const fs=require('fs/promises'),path=require('path'),sharp=require('sharp'),assert=require('assert/strict');(async()=>{const root=process.argv[1],rows=[],thumbs=[];for(let i=1;i<=5;i++){const name=String(i).padStart(2,'0')+'.jpg',file=path.join(root,name),m=await sharp(file).metadata();await sharp(file).stats();assert.equal(m.width,1080);assert.equal(m.height,1350);assert.equal(m.space,'srgb');assert.equal(m.format,'jpeg');assert.equal(m.exif,undefined);assert.equal(m.xmp,undefined);assert.equal(m.orientation,undefined);rows.push({name,width:m.width,height:m.height,space:m.space,format:m.format,exif:false,orientationMetadata:false});thumbs.push(await sharp(file).resize(216,270,{fit:'contain'}).toBuffer());}await sharp({create:{width:1080,height:270,channels:3,background:'white'}}).composite(thumbs.map((input,i)=>({input,left:216*i,top:0}))).jpeg().toFile(path.join(root,'contact-sheet.jpg'));console.log(JSON.stringify(rows));})().catch(e=>{console.error(e.message);process.exit(1)});'''
p=subprocess.run([str(BASE/'scripts/media-compose.sh'),'exec','-T','media-worker','node','-e',program,str(folder)],capture_output=True,text=True,timeout=120);assert p.returncode==0,p.stderr
result={'status':'passed','jobId':job,'folder':str(folder),'images':json.loads(p.stdout),'allRemoteSha256Match':True,'expected':expected,'localCopiesPendingExport':True}
(BASE/'tests/phase1-delivery-validation.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps(result))
