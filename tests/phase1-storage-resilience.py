import pathlib,json,subprocess,os,sys,concurrent.futures
from unittest import mock
BASE=pathlib.Path('/data/apps/stt-social');sys.path.insert(0,str(BASE/'scripts'))
from storage import Toolkit,StorageError
results={}
def bridge(payload,env=None):return subprocess.run(['python3',str(BASE/'scripts/media-storage.py')],input=json.dumps(payload),text=True,capture_output=True,env=env,timeout=60)
ids=['phase1-reservation-race-a','phase1-reservation-race-b']
with concurrent.futures.ThreadPoolExecutor(2) as executor:
    codes=list(executor.map(lambda job:bridge({'operation':'reserve','jobId':job,'bytes':25*1024**3}).returncode,ids))
assert sorted(codes)==[0,4],codes
for job,code in zip(ids,codes):
    if code==0:assert bridge({'operation':'release','jobId':job}).returncode==0
results['atomic-cross-process-reservations']={'passed':True,'exitCodes':codes}
environment=dict(os.environ,STT_MIN_FREE_BYTES=str(2**63))
p=bridge({'operation':'reserve','jobId':'phase1-space-simulation','bytes':1024},environment);assert p.returncode==4
results['simulated-low-free-space']={'passed':True,'exitCode':p.returncode}
tool=Toolkit()
failure=subprocess.CompletedProcess(args=['rclone'],returncode=5,stdout=b'',stderr=b'simulated provider transfer quota exhausted')
with mock.patch('storage.subprocess.run',return_value=failure) as run,mock.patch('storage.time.sleep') as sleeps:
    try:tool.run('copyto','synthetic-local','stt-mega:STT-Social/system/backups/test-quota')
    except StorageError as error:assert error.code==5
    else:raise AssertionError('Quota failure not propagated')
    assert run.call_count==3
    assert mock.call(3.1) in sleeps.call_args_list and mock.call(6.2) in sleeps.call_args_list
results['simulated-provider-quota-retry']={'passed':True,'attempts':3,'realProviderQuotaExceeded':False}
e2e=json.loads((BASE/'tests/phase1-e2e.json').read_text());job=e2e['jobs']['reel']
source=BASE/'cache/processing'/job/'inputs/00.mp4'
partial=source.with_name(source.name+'.partial-e2e-owned')
assert source.is_file();partial.write_bytes(source.read_bytes()[:1024])
results['orphan-partial-created']={'path':str(partial),'bytes':1024,'expected':'Removed only after prefix comparison against verified complete source'}
p=subprocess.run([str(BASE/'scripts/storage-cache-cleanup.sh')],capture_output=True,text=True,timeout=60)
assert p.returncode==0 and source.is_file() and partial.is_file()
results['phase0-cleanup-respects-worker-lease']={'passed':True}
(BASE/'tests/phase1-storage-resilience.json').write_text(json.dumps(results,indent=2)+'\n');print(json.dumps(results))
