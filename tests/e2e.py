#!/usr/bin/env python3
import importlib.util
import json
import os
import pathlib
import resource
import shutil
import subprocess
import sys
import time
import uuid

spec = importlib.util.spec_from_file_location('storage', pathlib.Path(__file__).parents[1]/'scripts/storage.py')
s = importlib.util.module_from_spec(spec)
spec.loader.exec_module(s)


def main():
    os.umask(0o077)
    t = s.Toolkit()
    run_id = 'phase0-' + uuid.uuid4().hex
    relative = 'system/backups/tests/' + run_id
    local = t.cache/'uploads'/run_id
    local.mkdir()
    results = dict(runId=run_id, startedAt=s.now(), benchmark=[], tests={}, generatedRemoteFiles=[])
    report = t.base/'tests'/('results-'+run_id+'.json')
    generated = []

    def save():
        report.write_text(json.dumps(results, indent=2, ensure_ascii=False)+'\n')

    def timed(*args):
        before = resource.getrusage(resource.RUSAGE_CHILDREN)
        start = time.monotonic()
        t.run(*args)
        elapsed = time.monotonic()-start
        after = resource.getrusage(resource.RUSAGE_CHILDREN)
        cpu = after.ru_utime+after.ru_stime-before.ru_utime-before.ru_stime
        return dict(seconds=round(elapsed,3),cpuSeconds=round(cpu,3),cpuPercent=round(100*cpu/elapsed,2),peakChildRssKiB=after.ru_maxrss)

    try:
        quota = json.loads(t.run('about','stt-mega:','--json'))
        results['remoteStorageBefore'] = quota
        if quota.get('free',0) < 2_000_000_000:
            raise s.StorageError('Insufficient remote quota for benchmark',4)
        results['tests']['connectivity'] = bool(json.loads(t.run('lsjson',t.root,'--dirs-only')))
        for mb in (10,100,500):
            size = mb*1_000_000
            t.capacity(size*3)
            source = local/('test %s MB Itália.bin'%mb)
            with source.open('wb') as f:
                for _ in range(mb):
                    f.write(os.urandom(1_000_000))
            remote = relative+'/'+source.name
            # Record intent before upload, permitting exact cleanup after interruption.
            generated.append(remote)
            results['generatedRemoteFiles'] = generated
            save()
            up = timed('copyto',source,t.remote(remote),'--immutable')
            entry = t.stat(remote)
            assert entry and entry['Size']==size
            target = local/('download-%s.bin'%mb)
            down = timed('copyto',t.remote(remote),target)
            assert s.digest(source)==s.digest(target), 'SHA256 mismatch'
            up['MBps'] = round(mb/up['seconds'],3)
            down['MBps'] = round(mb/down['seconds'],3)
            results['benchmark'].append(dict(sizeBytes=size,upload=up,download=down,sha256=s.digest(source),integrity=True))
            results['tests']['upload-download-sha256-%sMB'%mb] = True
            save()
            if mb==10 and '--benchmark-only' not in sys.argv:
                cache_rel = str(source.relative_to(t.cache))
                t.upload(cache_rel, remote)
                results['tests']['duplicate-idempotent'] = True
                try:
                    t.download(relative+'/missing.bin','downloads/'+run_id+'/missing')
                    raise AssertionError('Missing file accepted')
                except s.StorageError as e:
                    assert e.code == 3
                results['tests']['missing-file'] = True
                original = t.minimum
                t.minimum = shutil.disk_usage(t.cache).free+1
                try:
                    t.download(remote,'downloads/'+run_id+'/blocked')
                    raise AssertionError('Space limit ignored')
                except s.StorageError as e:
                    assert e.code == 4
                finally:
                    t.minimum = original
                results['tests']['insufficient-space'] = True
                # An interrupted local process leaves an unverified partial; cleanup preserves it.
                partial = local/'interrupted.partial'
                proc = subprocess.Popen([sys.executable,'-c',"import sys,time;f=open(sys.argv[1],'wb');f.write(b'partial');f.flush();time.sleep(60)",str(partial)])
                time.sleep(.4); proc.terminate(); proc.wait()
                t.cleanup(only=[cache_rel, str(partial.relative_to(t.cache))])
                assert partial.exists()
                results['tests']['interrupted-unverified-preserved'] = True
            source.unlink(missing_ok=True)
            target.unlink()
        results['status']='passed'
    except Exception as e:
        results.update(status='failed',error=str(e))
        raise
    finally:
        for remote in generated:
            try:
                t.run('deletefile',t.remote(remote))
            except s.StorageError as e:
                results.setdefault('cleanupErrors',[]).append(str(e))
        # Only this invocation's generated directory, under its validated cache parent.
        shutil.rmtree(local)
        results['completedAt']=s.now()
        results['localAvailableBytes']=shutil.disk_usage(t.cache).free
        save()
        print(str(report),flush=True)


if __name__=='__main__':
    import fcntl
    with (s.Toolkit().base/'config/toolkit.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        main()
