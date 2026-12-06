"""Read-only NAS evidence. Never serialize Docker environment values or configuration secrets."""
import datetime,json,pathlib,re,shutil,subprocess,urllib.request
base=pathlib.Path('/data/apps/stt-social')
def command(args):return subprocess.check_output(args,text=True,timeout=40)
def api(route):
 key=(base/'config/internal-api-key').read_text().strip()
 with urllib.request.urlopen(urllib.request.Request('http://127.0.0.1:3181'+route,headers={'Authorization':'Bearer '+key}),timeout=90)as r:return json.load(r)
ids=command(['docker','ps','-q']).split();raw=json.loads(command(['docker','inspect',*ids]));current={x['Name'].lstrip('/'):x for x in raw}
baseline=json.loads((base/'state/phase2-baseline.json').read_text());old=[x for x in baseline if not x['name'].startswith('stt-social-media-')];problems=[]
for previous in old:
 now=current.get(previous['name'])
 if not now or previous['id']!=now['Id'] or previous['startedAt']!=now['State']['StartedAt'] or not now['State']['Running']:problems.append(previous['name'])
runtime=[]
for name,c in current.items():
 if not name.startswith('stt-social-media-'):continue
 runtime.append({'name':name,'id':c['Id'],'startedAt':c['State']['StartedAt'],'image':c['Image'],'user':c['Config']['User'],'readonly':c['HostConfig']['ReadonlyRootfs'],'privileged':c['HostConfig']['Privileged'],'capDrop':c['HostConfig']['CapDrop'],'cpu':c['HostConfig']['NanoCpus'],'memory':c['HostConfig']['Memory'],'restartCount':c['RestartCount']})
claude=current['stt-social-media-claude-code-1'];mounts=[x['Destination']for x in claude['Mounts']];envNames=[x.split('=',1)[0]for x in claude['Config']['Env']]
soak=base/'state/editorial-soak-20261206.jsonl';samples=[json.loads(x)for x in soak.read_text().splitlines()]if soak.exists()else[];observations=[x for x in samples if 'time'in x]
result={'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'containersRunning':len(current),'previousServicesChecked':len(old),'previousServiceProblems':problems,'runtime':runtime,'health':api('/health'),'editorial':api('/editorial/settings'),'ai':api('/editorial/claude/status'),'publication':api('/publishing/settings'),'claudeBoundary':{'mountDestinations':mounts,'dockerSocketMounted':'/var/run/docker.sock'in mounts,'credentialEnvironmentNamesPresent':any(re.search('API_KEY|AUTH_TOKEN|MEGA|INSTAGRAM|DATABASE|REDIS',x)for x in envNames)},'cache':{'bytes':sum(p.stat().st_size for p in(base/'cache').rglob('*')if p.is_file()and not p.is_symlink()),'limitBytes':40*1024**3,'freeBytes':shutil.disk_usage(base).free,'reservations':json.loads((base/'config/reservations.json').read_text())},'soak':{'requestedHours':24,'observedSamples':len(observations),'observedSeconds':round(observations[-1]['time']-observations[0]['time'],1)if observations else 0,'completed':any(x.get('completedRequestedDuration')for x in samples),'observationErrors':sum('observationError'in x for x in observations)}}
out=base/'tests/final-runtime.json';out.write_text(json.dumps(result,ensure_ascii=False,indent=2));print(json.dumps({'report':str(out),'containersRunning':len(current),'previousServicesPreserved':not problems,'soak':result['soak'],'cacheBytes':result['cache']['bytes']}));assert len(old)==100 and not problems
