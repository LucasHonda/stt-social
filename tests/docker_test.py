import hashlib
import json
import os
import pathlib
import subprocess
import time
import uuid
import fcntl
import importlib.util

base = pathlib.Path(__file__).resolve().parents[1]
os.umask(0o077)
lock=(base/'config/toolkit.lock').open('a')
fcntl.flock(lock,fcntl.LOCK_EX)
spec=importlib.util.spec_from_file_location('storage',base/'scripts/storage.py')
s=importlib.util.module_from_spec(spec); spec.loader.exec_module(s)
tool=s.Toolkit()
tool.capacity(3_000_000)
run_id = 'docker-' + uuid.uuid4().hex
folder = base/'cache'/'uploads'/run_id
folder.mkdir()
source = folder/'source.bin'
target = folder/'download.bin'
source.write_bytes(os.urandom(1_000_000))
remote = 'stt-mega:STT-Social/system/backups/tests/'+run_id+'.bin'
result = dict(runId=run_id, remote=remote)


def run(*args):
    time.sleep(3.2)
    proc = subprocess.run(['docker','compose','-f',str(base/'compose.yaml'),'run','--rm','--no-deps','storage',
        '--timeout','60s','--contimeout','15s','--retries','1',*args],capture_output=True,timeout=180)
    (base/'config/last-command').write_text(str(time.time()))
    if proc.returncode:
        raise RuntimeError('Docker rclone failed: exit '+str(proc.returncode))
    return proc.stdout


try:
    result['version']=run('version').decode().splitlines()[0]
    run('copyto','/data/uploads/'+run_id+'/source.bin',remote,'--immutable')
    run('copyto',remote,'/data/uploads/'+run_id+'/download.bin')
    assert hashlib.sha256(source.read_bytes()).digest()==hashlib.sha256(target.read_bytes()).digest()
    result.update(status='passed',sha256=hashlib.sha256(source.read_bytes()).hexdigest(),bytes=source.stat().st_size)
finally:
    try:
        run('deletefile',remote)
        result['remoteCleanup']=True
    except Exception:
        result['remoteCleanup']=False
    for p in folder.iterdir():
        p.unlink()
    folder.rmdir()
    (base/'tests'/'docker-results.json').write_text(json.dumps(result,indent=2)+'\n')
print(json.dumps(result))
