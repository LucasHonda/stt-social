import pathlib,subprocess,json,time,os
BASE=pathlib.Path('/data/apps/stt-social');output=BASE/'tests/phase1-service-monitor.jsonl'
baseline={line.split('|')[0] for line in (BASE/'tests/phase1-services-before.txt').read_text().splitlines()}
stop=BASE/'state/phase1-monitor.stop'
start=time.time()
while time.time()-start<7200 and not stop.exists():
    rows=subprocess.check_output(['docker','ps','--format','{{.Names}}|{{.Status}}'],text=True).splitlines()
    running={row.split('|')[0]:row.split('|',1)[1] for row in rows}
    bad=[name for name in baseline if name not in running or 'unhealthy' in running[name] or 'Restarting' in running[name]]
    memory=pathlib.Path('/proc/meminfo').read_text().splitlines()
    available=next(int(line.split()[1])*1024 for line in memory if line.startswith('MemAvailable:'))
    sample=dict(time=time.time(),load1=os.getloadavg()[0],availableMemoryBytes=available,existingRunning=sum(n in running for n in baseline),existingProblems=bad)
    stats=subprocess.run(['docker','stats','--no-stream','--format','{{json .}}','stt-social-media-media-worker-1'],capture_output=True,text=True,timeout=10)
    if stats.returncode==0:
        try:sample['worker']=json.loads(stats.stdout)
        except ValueError:pass
    with output.open('a') as f:f.write(json.dumps(sample)+'\n')
    time.sleep(10)
print('Monitoring finished; samples recorded without changing existing services')
