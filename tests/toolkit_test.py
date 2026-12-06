"""Small real roundtrip through the public shell commands, including no-overwrite."""
import json
import os
import pathlib
import subprocess
import uuid

base=pathlib.Path(__file__).resolve().parents[1]
os.umask(0o077)
run_id='toolkit-'+uuid.uuid4().hex
folder=base/'cache/uploads'/run_id
folder.mkdir()
source=folder/'Itália #1.bin'
data=os.urandom(128_000)
source.write_bytes(data)
local=str(source.relative_to(base/'cache'))
destination='downloads/'+run_id+'/Itália #1.bin'
remote='system/backups/tests/'+run_id+'.bin'
results={}


def call(command,*args,code=0):
    result=subprocess.run([str(base/'scripts'/('storage-'+command+'.sh')),*args],capture_output=True,timeout=240)
    assert result.returncode==code, '%s exit=%s expected=%s'%(command,result.returncode,code)
    return result.stdout.decode()


try:
    call('upload',local,remote)
    call('download',remote,destination)
    assert (base/'cache'/destination).read_bytes()==data
    call('verify',destination,remote)
    results['shell-upload-download-verify']=True
    source.write_bytes(bytes([data[0]^1])+data[1:])
    call('upload',local,remote,code=6)
    results['different-content-refused']=True
    source.write_bytes(data)
    # Cleanup only test-owned receipts, under the same global lock.
    import importlib.util,fcntl
    spec=importlib.util.spec_from_file_location('storage',base/'scripts/storage.py')
    s=importlib.util.module_from_spec(spec);spec.loader.exec_module(s)
    tool=s.Toolkit()
    with (base/'config/toolkit.lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX)
        removed=tool.cleanup(only=[local,destination])['removed']
        assert sorted(removed)==sorted([local,destination])
        tool.run('deletefile',tool.remote(remote))
    results['scoped-cleanup']=True
    folder.rmdir()
    (base/'cache/downloads'/run_id).rmdir()
finally:
    (base/'tests/toolkit-results.json').write_text(json.dumps(results,indent=2)+'\n')
print(json.dumps(results))
