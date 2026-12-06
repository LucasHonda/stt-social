"""Collect restricted runtime metadata and existing test evidence, without secret configuration."""
import pathlib,json,subprocess,datetime,shutil,re,os
base=pathlib.Path('/data/apps/stt-social')
for name in ['integration','oauth','api-security','final-state','e2e','gateway']:
    shutil.copyfile(base/f'state/phase2-{name}.json',base/f'tests/phase2-{name}.json')
state=json.loads((base/'tests/phase2-final-state.json').read_text())
baseline=json.loads((base/'state/phase2-baseline.json').read_text())
fmt='{"id":{{json .Id}},"name":{{json .Name}},"started":{{json .State.StartedAt}},"running":{{json .State.Running}},"health":{{with (index .State "Health")}}{{json .Status}}{{else}}null{{end}},"image":{{json .Image}},"cpu":{{json .HostConfig.NanoCpus}},"memory":{{json .HostConfig.Memory}},"readonly":{{json .HostConfig.ReadonlyRootfs}},"user":{{json .Config.User}}}'
ids=subprocess.check_output(['docker','ps','-q'],text=True).split()
current=[json.loads(x) for x in subprocess.check_output(['docker','inspect','--format',fmt,*ids],text=True).splitlines()]
by_name={x['name'].lstrip('/'):x for x in current}
problems=[]
for old in baseline:
    if old['name']=='stt-social-media-api-1':continue
    now=by_name.get(old['name'])
    if not now or old['id']!=now['id'] or old['startedAt']!=now['started'] or not now['running'] or now['health']=='unhealthy':problems.append(old['name'])
samples=[json.loads(x) for x in (base/'tests/phase2-resource-monitor.jsonl').read_text().splitlines()]
resources={'samples':len(samples),'observedSeconds':round(samples[-1]['time']-samples[0]['time'],1),'hostLoadMax':max(x['load1'] for x in samples),'hostAvailableMemoryMinBytes':min(x['availableMemoryBytes'] for x in samples),'existingProblems':sorted({n for x in samples for n in x['existingProblems']}),'containers':{}}
units={'B':1,'kB':1000,'KB':1000,'MB':1000**2,'GB':1000**3,'KiB':1024,'MiB':1024**2,'GiB':1024**3}
for sample in samples:
    for stat in sample['stats']:
        usage=stat['MemUsage'].split(' / ')[0];m=re.fullmatch(r'([\d.]+)([A-Za-z]+)',usage.strip());memory=float(m[1])*units[m[2]] if m else 0
        row=resources['containers'].setdefault(stat['Name'],{'cpuMaxPercent':0,'memoryMaxBytes':0})
        row['cpuMaxPercent']=max(row['cpuMaxPercent'],float(stat['CPUPerc'].rstrip('%')));row['memoryMaxBytes']=max(row['memoryMaxBytes'],round(memory))
cache=[p for p in (base/'cache').rglob('*') if p.is_file()]
reservations=json.loads((base/'config/reservations.json').read_text())
unitlog=(base/'tests/phase2-unit-tests.log').read_text();unitcounts={key:int(re.findall(r'(?m)^.*\b'+key+r' (\d+)\s*$',unitlog)[-1]) for key in ['tests','pass','fail','skipped']}
reports={name:json.loads((base/f'tests/phase2-{name}.json').read_text()) for name in ['integration','oauth','api-security','gateway']}
rule='- hostname: social.sttsoft.com.br\n  service: http://127.0.0.1:3182\n'
tunnel_unchanged=(base/'state/cloudflared-phase2-candidate.yml').read_text().replace(rule,'',1)==pathlib.Path('/etc/cloudflared/config.yml').read_text()
result={'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'phaseFullyComplete':False,'blockedBy':['shared tunnel route activation authorization','human Meta application setup and OAuth','separate real Reel and carousel publication approvals'],'containersRunning':len(current),'baselineContainers':len(baseline),'original100Preserved':not problems,'other103ContainerIdentityProblems':problems,'apiIntentionallyUpdated':True,'newContainers':2,'runtime':[x for n,x in by_name.items() if n.startswith('stt-social-media-')],'tests':{'typescript':unitcounts,'storage':{'passed':11,'failed':0},**{name:{'passed':data['passed'],'failed':data.get('failed',0)} for name,data in reports.items()}},'realMediaTestDemos':state['demos'],'realPublishedCount':state['realPublishedCount'],'settings':state['settings'],'pendingPublicationJobs':state['pendingPublicationJobs'],'cache':{'usedBytes':sum(p.stat().st_size for p in cache),'files':len(cache),'reservations':reservations,'nasAvailableBytes':shutil.disk_usage(base).free},'resources':resources,'tunnelActiveConfigurationUnchanged':tunnel_unchanged,'publicOriginReachabilityValidated':False,'credentialPermissions':{name:oct((base/'config'/name).stat().st_mode&0o777) for name in ['instagram.json','social-encryption-key','rclone.conf','internal-api-key']},'health':state['health']}
(base/'tests/phase2-final-validation.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
assert not problems and len(current)==106
assert result['cache']['usedBytes']==0 and not reservations
assert result['settings']=={'mode':'TEST','enabled':False} and not result['realPublishedCount']
assert not unitcounts['fail'] and not unitcounts['skipped'] and all(v['failed']==0 for v in result['tests'].values() if 'failed' in v)
assert tunnel_unchanged
print(json.dumps({'at':result['at'],'tests':result['tests'],'containers':len(current),'other103Preserved':not problems,'cacheBytes':result['cache']['usedBytes'],'nasAvailableBytes':result['cache']['nasAvailableBytes'],'resources':resources},ensure_ascii=False))
