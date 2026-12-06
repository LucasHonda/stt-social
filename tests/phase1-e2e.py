"""Live NAS-only HTTP/queue/MEGA lifecycle. Uses synthetic fixtures exclusively."""
import pathlib,json,urllib.request,urllib.error,time,subprocess,sys,fcntl,hashlib
BASE=pathlib.Path('/data/apps/stt-social');sys.path.insert(0,str(BASE/'scripts'))
from storage import Toolkit
KEY=(BASE/'config/internal-api-key').read_text().strip()
REPORT=BASE/'tests/phase1-e2e.json'
results=json.loads(REPORT.read_text()) if REPORT.exists() else {'checks':{},'jobs':{},'events':[]}
def save():REPORT.write_text(json.dumps(results,indent=2)+'\n')
def event(name,**extra):
    row=dict(time=time.time(),event=name,**extra);results['events'].append(row);save();print(json.dumps(row),flush=True)
def call(route,body=None,key=None,expected=200,auth=True):
    headers={'Content-Type':'application/json','x-correlation-id':'phase1-e2e'}
    if auth:headers['Authorization']='Bearer '+KEY
    if key:headers['Idempotency-Key']=key
    req=urllib.request.Request('http://127.0.0.1:3181'+route,data=json.dumps(body).encode() if body is not None else None,headers=headers)
    try:
        with urllib.request.urlopen(req,timeout=120) as response:code=response.status;data=json.load(response)
    except urllib.error.HTTPError as error:code=error.code;data=json.loads(error.read())
    allowed=expected if isinstance(expected,tuple) else (expected,)
    assert code in allowed,(route,code,data)
    return data
def wait(job_id,predicate,timeout=3600,allow_failed=False):
    end=time.time()+timeout;last=None
    while time.time()<end:
        job=call('/jobs/'+job_id)
        snapshot=(job['status'],int(job['progress']) if job.get('progress') is not None else None)
        if snapshot!=last:event('job-progress',jobId=job_id,status=job['status'],progress=job.get('progress'),attempts=job['attempts']);last=snapshot
        if predicate(job):return job
        if job['status']=='FAILED' and not allow_failed:raise AssertionError(('Unexpected failure',job['error']))
        time.sleep(1)
    raise TimeoutError(job_id)
def retry(job_id):
    time.sleep(2)
    return call('/jobs/'+job_id+'/retry',{},expected=201)
def bridge(payload):
    p=subprocess.run(['python3',str(BASE/'scripts/media-storage.py')],input=json.dumps(payload),text=True,capture_output=True,timeout=1800)
    assert p.returncode==0,(payload['operation'],p.returncode)
    return json.loads(p.stdout)

def main():
    call('/health',expected=401,auth=False);results['checks']['internal-auth']=True
    call('/timelines/validate',{'schemaVersion':'999'},expected=400);results['checks']['invalid-timeline']=True
    call('/media/inspect',{'source':'../credentials'},expected=400);results['checks']['path-traversal']=True
    call('/jobs?limit=oops',expected=400);results['checks']['pagination-validation']=True
    openapi=call('/openapi.json');assert len(openapi['paths'])>=18;results['checks']['openapi']=True
    fixtures=json.loads((BASE/'state/phase1-fixtures.json').read_text())
    timeline=json.loads((BASE/'state/examples/demo.timeline.json').read_text())
    assert abs(call('/timelines/validate',timeline,expected=201)['duration']-30)<0.001
    assert call('/timelines/dry-run',timeline,expected=201)['dryRun']
    results['checks']['timeline-dry-run']=True
    reel_body={'timeline':timeline,'outputPrefix':'rendered/reels/phase-1-demo'}
    # Create a known synthetic collision: the engine must refuse overwrite, then recover.
    collision=b'STT-PHASE1-COLLISION-TEST'
    collision_job='phase1-upload-collision'
    if not results['checks'].get('collision-prepared'):
        directory=pathlib.Path(bridge({'operation':'reserve','jobId':collision_job,'bytes':10*1024**2})['directory'])
        (directory/'outputs').mkdir(exist_ok=True);(directory/'outputs/collision').write_bytes(collision)
        bridge({'operation':'upload','jobId':collision_job,'local':'outputs/collision','remote':'rendered/reels/phase-1-demo/reel.mp4'})
        bridge({'operation':'cleanup','jobId':collision_job,'files':['outputs/collision']});bridge({'operation':'release','jobId':collision_job})
        results['checks']['collision-prepared']=True;save()
    reel=call('/renders/reel',reel_body,'phase1-demo-reel-v1',expected=201);reel_id=reel['id'];results['jobs']['reel']=reel_id;save()
    assert call('/renders/reel',reel_body,'phase1-demo-reel-v1',expected=201)['id']==reel_id
    results['checks']['idempotent-submit']=True
    if not results['checks'].get('cancel-during-render'):
        wait(reel_id,lambda j:j['status']=='RENDERING' and (j.get('progress') or 0)>1)
        call('/jobs/'+reel_id+'/cancel',{},expected=201)
        wait(reel_id,lambda j:j['status']=='CANCELLED')
        assert any((BASE/'cache/processing'/reel_id/'inputs').iterdir())
        results['checks']['cancel-during-render']=True;save();event('cancel-verified',jobId=reel_id)
        retry(reel_id)
    if not results['checks'].get('isolated-worker-restart'):
        wait(reel_id,lambda j:j['status']=='RENDERING' and (j.get('progress') or 0)>1)
        subprocess.run([str(BASE/'scripts/media-compose.sh'),'restart','media-worker'],check=True)
        results['checks']['isolated-worker-restart']=True;save();event('worker-restarted',jobId=reel_id)
    if not results['checks'].get('upload-failure-and-retry'):
        failed=wait(reel_id,lambda j:j['status']=='FAILED',allow_failed=True)
        assert failed['error']['code']=='STORAGE_FAILED',failed['error']
        assert (BASE/'cache/processing'/reel_id/'outputs/reel.mp4').stat().st_size>1_000_000
        tool=Toolkit()
        with (BASE/'config/toolkit.lock').open('a') as lock:
            fcntl.flock(lock,fcntl.LOCK_EX)
            assert tool.run('cat',tool.remote('rendered/reels/phase-1-demo/reel.mp4'))==collision
            tool.run('deletefile',tool.remote('rendered/reels/phase-1-demo/reel.mp4'))
        retry(reel_id);results['checks']['upload-failure-and-retry']=True;save();event('upload-failure-recovered',jobId=reel_id)
    completed=wait(reel_id,lambda j:j['status']=='COMPLETED')
    assert completed['result']['cleanup']['completed']
    assert completed['result']['provider']=='intel_vaapi'
    results['reel']=completed['result'];results['checks']['reel-e2e']=True;save()
    carousel_body=json.loads((BASE/'state/examples/demo.carousel.json').read_text())
    carousel=call('/renders/carousel',carousel_body,'phase1-demo-carousel-v1',expected=201);results['jobs']['carousel']=carousel['id'];save()
    completed=wait(carousel['id'],lambda j:j['status']=='COMPLETED')
    assert len([o for o in completed['result']['outputs'] if o['name'].endswith('.jpg')])==5
    results['carousel']=completed['result'];results['checks']['carousel-e2e']=True;save()
    missing=call('/media/inspect',{'source':'library/phase1-synthetic-fixtures/missing.mp4'},'phase1-missing-source',expected=201)
    failed=wait(missing['id'],lambda j:j['status']=='FAILED',allow_failed=True);assert failed['error']['code']=='SOURCE_NOT_FOUND';results['checks']['download-failure']=True
    invalid=call('/media/inspect',{'source':fixtures['invalid']},'phase1-invalid-media',expected=201)
    failed=wait(invalid['id'],lambda j:j['status']=='FAILED',allow_failed=True);assert failed['error']['code'] in ('PROCESS_FAILED','INVALID_MEDIA');results['checks']['invalid-media-no-fallback']=True
    time.sleep(2);cleanup=call('/jobs/'+invalid['id']+'/cleanup',{},expected=201);assert cleanup['released'];results['checks']['safe-retained-cleanup']=True
    logs=call('/jobs/'+reel_id+'/logs?limit=500');assert any(e['event'].get('state')=='COMPLETED' for e in logs['items']);results['checks']['durable-logs']=True
    results['status']='passed';save();event('phase1-e2e-passed')

if __name__=='__main__':
    try:main()
    except Exception as error:results['status']='failed';results['error']=str(error);save();raise
