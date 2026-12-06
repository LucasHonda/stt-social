"""Read-only bounded observation; no requests to Meta or mutation of other services."""
import pathlib,subprocess,json,time,os
base=pathlib.Path('/data/apps/stt-social')
original=json.loads((base/'state/phase2-baseline.json').read_text())
baseline={x['name'] for x in original if x['name']!='stt-social-media-api-1'}
output=base/'tests/phase2-resource-monitor.jsonl'
deadline=time.time()+600
while time.time()<deadline and not (base/'state/phase2-monitor.stop').exists():
    rows=subprocess.check_output(['docker','ps','--format','{{.Names}}|{{.Status}}'],text=True).splitlines()
    running={r.split('|')[0]:r.split('|',1)[1] for r in rows}
    available=next(int(l.split()[1])*1024 for l in pathlib.Path('/proc/meminfo').read_text().splitlines() if l.startswith('MemAvailable:'))
    samples=subprocess.check_output(['docker','stats','--no-stream','--format','{{json .}}','stt-social-media-publication-worker-1','stt-social-media-publication-public-1','stt-social-media-api-1'],text=True)
    sample={'time':time.time(),'load1':os.getloadavg()[0],'availableMemoryBytes':available,'existingProblems':[n for n in baseline if n not in running or 'unhealthy' in running[n] or 'Restarting' in running[n]],'stats':[json.loads(s) for s in samples.splitlines()]}
    with output.open('a') as f:f.write(json.dumps(sample)+'\n')
    time.sleep(10)
print('Bounded Phase 2 observation stopped')
