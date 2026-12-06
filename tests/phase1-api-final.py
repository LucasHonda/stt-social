import pathlib,json,urllib.request,urllib.error,subprocess,time,concurrent.futures
BASE=pathlib.Path('/data/apps/stt-social');KEY=(BASE/'config/internal-api-key').read_text().strip();results={}
def api(route,body=None,key=None,expected=200):
    headers={'Authorization':'Bearer '+KEY,'Content-Type':'application/json'}
    if key:headers['Idempotency-Key']=key
    req=urllib.request.Request('http://127.0.0.1:3181'+route,data=None if body is None else json.dumps(body).encode(),headers=headers)
    try:
        with urllib.request.urlopen(req,timeout=120) as r:code=r.status;data=json.load(r)
    except urllib.error.HTTPError as e:code=e.code;data=json.loads(e.read())
    assert code in (expected if isinstance(expected,tuple) else (expected,)),(route,code,data)
    return code,data
def node(program,extra=[]):
    code="const {queue}=require('./dist/src/queue');const {db}=require('./dist/src/db');(async()=>{await queue.waitUntilReady();try{"+program+"}finally{await queue.close();await db.end();}})().catch(e=>{console.error(e.message);process.exit(1)});"
    p=subprocess.run([str(BASE/'scripts/media-compose.sh'),'exec','-T',*extra,'api','node','-e',code],capture_output=True,text=True,timeout=120)
    assert p.returncode==0,p.stderr
    return json.loads(p.stdout) if p.stdout.strip() else None
ids=[]
try:
    node('await queue.pause();')
    def submit(i):
        body={'source':'library/phase1-admission-test/missing-'+str(i)+'.mp4','priority':i+1 if i<20 else 50}
        return api('/media/inspect',body,'phase1-admission-'+str(i),expected=(201,503))
    with concurrent.futures.ThreadPoolExecutor(21) as pool:responses=list(pool.map(submit,range(21)))
    admitted=[d for code,d in responses if code==201];ids=[d['id']for d in admitted]
    assert len(admitted)==20 and sum(code==503 for code,d in responses)==1
    health=api('/health')[1];assert health['queue']['pending']==20,health['queue']
    priorities=node("const jobs=await queue.getPrioritized(0,-1);console.log(JSON.stringify(jobs.map(j=>j.opts.priority))); ")
    assert priorities==sorted(priorities)
    results['concurrent-admission']={'passed':True,'admitted':20,'rejected503':1,'pendingObserved':20}
    results['priority-order']={'passed':True,'priorities':priorities}
finally:
    for job_id in ids:api('/jobs/'+job_id+'/cancel',{},expected=201)
    node('await queue.resume();')
assert api('/health')[1]['queue']['pending']==0
api('/jobs/------------------------------------',expected=404);results['uuid-validation']=True
guard=node("const assert=require('assert/strict');const {EngineService}=require('./dist/src/service');try{await new EngineService().submit({type:'tool',tool:'inspect_media',sources:['library/phase1-synthetic-fixtures/video-1.mp4']},'phase1-load-refusal','test');throw Error('Load guard allowed job');}catch(e){assert.equal(e.code,'BACKPRESSURE');console.log(JSON.stringify({passed:true,code:e.code}));}",extra=['-e','MAX_NAS_LOAD=-1'])
results['simulated-load-backpressure']=guard
e2e=json.loads((BASE/'tests/phase1-e2e.json').read_text());reel_id=e2e['jobs']['reel'];old=api('/jobs/'+reel_id)[1]
assert old['status']=='COMPLETED'
program="const id="+json.dumps(reel_id)+";const row=(await db.query('SELECT * FROM media_jobs WHERE id=$1',[id])).rows[0];if(row.status!=='COMPLETED')throw Error('Unsafe checkpoint precondition');row.result.cleanup.completed=false;await db.query(\"UPDATE media_jobs SET status='UPLOADING',step='CLEANUP',result=$2 WHERE id=$1\",[id,row.result]);"
node(program)
deadline=time.time()+90
while time.time()<deadline:
    recovered=api('/jobs/'+reel_id)[1]
    if recovered['status']=='COMPLETED':break
    time.sleep(1)
assert recovered['status']=='COMPLETED' and recovered['result']['outputs']==old['result']['outputs']
logs=api('/jobs/'+reel_id+'/logs?limit=500')[1]['items'];assert any(x['event'].get('resume')=='verified-publication-cleanup' for x in logs)
results['published-checkpoint-recovery']={'passed':True,'sameOutputs':True,'rerenderRequired':False}
for command in [['capabilities'],['timeline','validate','--file',str(BASE/'state/examples/demo.timeline.json')],['render','--file',str(BASE/'state/examples/demo.timeline.json'),'--output-prefix','rendered/reels/phase-1-demo','--key','phase1-demo-reel-v1','--wait'],['carousel','--file',str(BASE/'state/examples/demo.carousel.json'),'--key','phase1-demo-carousel-v1','--wait']]:
    p=subprocess.run([str(BASE/'scripts/stt-social'),*command],capture_output=True,text=True,timeout=120);assert p.returncode==0,p.stderr;json.loads(p.stdout)
results['cli-live-contracts']=True
results['health']=api('/health')[1]
results['status']='passed';(BASE/'tests/phase1-api-final.json').write_text(json.dumps(results,indent=2)+'\n');print(json.dumps(results))
