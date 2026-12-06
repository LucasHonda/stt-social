"""Isolated failure tests: no host network changes, no real account changes."""
import importlib.util
import json
import os
import pathlib
import subprocess
import tempfile
import time
import uuid
from unittest import mock

base=pathlib.Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('storage',base/'scripts/storage.py')
s=importlib.util.module_from_spec(spec); spec.loader.exec_module(s)
t=s.Toolkit()
results={}
os.umask(0o077)
with tempfile.TemporaryDirectory(prefix='resilience-',dir=base/'tests') as tmp:
    tmp=pathlib.Path(tmp)
    isolated=tmp/'isolated'; isolated.mkdir()
    for directory in ('config','logs','cache/downloads','cache/uploads'):
        (isolated/directory).mkdir(parents=True,exist_ok=True)
    (isolated/'config/storage.json').write_text((base/'config/storage.json').read_text())
    with mock.patch.dict(os.environ,{'STT_STORAGE_BASE':str(isolated)}):
        cleanup_tool=s.Toolkit()
    cfg=tmp/'rclone.conf'
    cfg.write_text('[offline]\ntype = http\nurl = http://127.0.0.1:9\n')
    p=subprocess.run([t.binary,'--config',str(cfg),'lsjson','offline:', '--retries','1','--low-level-retries','1','--contimeout','2s','--timeout','2s'],capture_output=True,timeout=15)
    assert p.returncode!=0
    results['connection-failure-isolated-localhost']=dict(passed=True,exitCode=p.returncode)
    # A deliberately invalid account, never the user's account or config.
    obscured=subprocess.run([t.binary,'obscure','intentionally-invalid-test-password'],capture_output=True,check=True).stdout.decode().strip()
    cfg.write_text('[invalid]\ntype = mega\nuser = stt-phase0-'+uuid.uuid4().hex+'@example.invalid\npass = '+obscured+'\n')
    time.sleep(3.2)
    p=subprocess.run([t.binary,'--config',str(cfg),'lsjson','invalid:','--retries','1','--low-level-retries','1','--contimeout','3s','--timeout','5s'],capture_output=True,timeout=30)
    assert p.returncode!=0
    results['invalid-credentials-isolated-config']=dict(passed=True,exitCode=p.returncode)
    # Interrupt an actual Rclone transfer locally, preserving its unverified output.
    source=tmp/'large.bin'
    source.write_bytes(os.urandom(1_000_000))
    folder=cleanup_tool.cache/'downloads'/('interrupted-'+uuid.uuid4().hex)
    folder.mkdir()
    target=folder/'data.partial'
    p=subprocess.Popen([t.binary,'copyto',str(source),str(target),'--bwlimit','1k'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    time.sleep(2)
    assert p.poll() is None, 'Transfer completed before interrupt'
    p.terminate(); p.wait(timeout=10)
    cleanup_tool.cleanup()
    # Rclone may remove its own partial on SIGTERM; toolkit must never delete
    # the unverified sentinel representing an abruptly killed transfer.
    sentinel=folder/'abrupt.partial'; sentinel.write_bytes(b'unverified')
    cleanup_tool.cleanup(); assert sentinel.exists()
    results['interrupted-rclone']=dict(passed=True,exitCode=p.returncode,partialRetained=sentinel.exists())
    for f in folder.iterdir(): f.unlink()
    folder.rmdir()
(base/'tests'/'resilience-results.json').write_text(json.dumps(results,indent=2)+'\n')
print(json.dumps(results))
