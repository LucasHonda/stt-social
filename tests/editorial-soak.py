#!/usr/bin/env python3
"""Read-only wall-clock observation or explicitly simulated multi-day workload fixture."""
import argparse, datetime, json, os, pathlib, subprocess, time, urllib.request
BASE=pathlib.Path(__file__).resolve().parents[1]

def command(args):
    result=subprocess.run(args,capture_output=True,text=True,timeout=30)
    if result.returncode:raise RuntimeError('Observation command failed: '+args[0])
    return result.stdout

def fixture(days):
    start=datetime.datetime(2027,5,1,tzinfo=datetime.timezone.utc);events=[]
    for day in range(days):
        for hour,kind,expected in [(6,'upload_incomplete','WAIT_STABLE'),(7,'upload_stable','CATALOG_ONCE'),(8,'duplicate_hash','REUSE_ANALYSIS'),(9,'large_file','CHECK_GLOBAL_CAPACITY'),(10,'low_quality','REQUIRES_REVIEW'),(11,'sensitive_document','QUARANTINED'),(12,'temporary_provider_failure','BOUNDED_RETRY'),(13,'budget_exhausted','BLOCK_PAID_CALLS'),(14,'worker_restart','RECOVER_WITHOUT_DUPLICATE'),(17,'daily_content','AWAIT_HUMAN_APPROVAL'),(18,'approved_schedule','CHECK_POLICY_AT_EXECUTION')]:
            events.append(dict(at=(start+datetime.timedelta(days=day,hours=hour)).isoformat(),kind=kind,expected=expected))
    return dict(kind='VIRTUAL_WORKLOAD_ONLY',days=days,wallClockSoak=False,backendExecuted=False,externalCalls=False,events=events)

def observe(output,hours,interval,stop):
    token=(BASE/'config/internal-api-key').read_text().strip()
    deadline=time.monotonic()+hours*3600;started=time.time();samples=0
    with output.open('x',encoding='utf-8') as target:
        target.write(json.dumps(dict(kind='WALL_CLOCK_MONITOR',startedAt=started,requestedHours=hours,paidCalls=False,externalMessages=False))+'\n');target.flush()
        while time.monotonic()<deadline and not stop.exists():
            row=dict(time=time.time(),elapsedSeconds=time.time()-started)
            try:
                request=urllib.request.Request('http://127.0.0.1:3181/health',headers={'Authorization':'Bearer '+token})
                with urllib.request.urlopen(request,timeout=20) as response:row['api']=json.load(response)
                ids=command([str(BASE/'scripts/media-compose.sh'),'ps','-q']).split()
                row['containers']=[json.loads(x) for x in command(['docker','stats','--no-stream','--format','{{json .}}',*ids]).splitlines()] if ids else []
                row['load']=list(os.getloadavg())
                row['availableMemoryBytes']=next(int(l.split()[1])*1024 for l in pathlib.Path('/proc/meminfo').read_text().splitlines() if l.startswith('MemAvailable:'))
                row['cacheBytes']=sum(p.stat().st_size for p in (BASE/'cache').rglob('*') if p.is_file() and not p.is_symlink())
                # Table-independent metadata query remains valid before editorial migrations.
                sql="SELECT json_build_object('databaseBytes',pg_database_size(current_database()),'tables',(SELECT json_object_agg(relname,n_live_tup) FROM pg_stat_user_tables),'transactionsCommitted',(SELECT xact_commit FROM pg_stat_database WHERE datname=current_database()))"
                row['database']=json.loads(command([str(BASE/'scripts/media-compose.sh'),'exec','-T','postgres','psql','-U','stt_social','-d','stt_social','-At','-c',sql]))
                ready=command([str(BASE/'scripts/media-compose.sh'),'exec','-T','postgres','psql','-U','stt_social','-d','stt_social','-At','-c',"SELECT to_regclass('public.ai_calls') IS NOT NULL AND to_regclass('public.editorial_runs') IS NOT NULL"]).strip()
                if ready=='t':
                    totals="SELECT json_build_object('aiCalls',(SELECT count(*) FROM ai_calls),'aiReservedUsd',(SELECT COALESCE(sum(reserved_usd),0) FROM ai_calls),'aiEstimatedUsd',(SELECT sum(estimated_usd) FROM ai_calls),'aiActualUsd',(SELECT sum(actual_usd) FROM ai_calls),'runStates',(SELECT json_object_agg(status,n) FROM (SELECT status,count(*) n FROM editorial_runs GROUP BY status) s))"
                    row['editorial']=json.loads(command([str(BASE/'scripts/media-compose.sh'),'exec','-T','postgres','psql','-U','stt_social','-d','stt_social','-At','-c',totals]))
            except Exception as error:row['observationError']=type(error).__name__
            target.write(json.dumps(row,ensure_ascii=False)+'\n');target.flush();samples+=1
            remaining=min(interval,max(0,deadline-time.monotonic()))
            while remaining>0 and not stop.exists():
                step=min(remaining,1);time.sleep(step);remaining-=step
        target.write(json.dumps(dict(kind='MONITOR_ENDED',elapsedSeconds=time.time()-started,samples=samples,completedRequestedDuration=time.monotonic()>=deadline,stoppedByFile=stop.exists()))+'\n')

def main():
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--hours',type=float);parser.add_argument('--sample-seconds',type=float,default=60);parser.add_argument('--days',type=int,default=7);parser.add_argument('--output',type=pathlib.Path,required=True);parser.add_argument('--stop-file',type=pathlib.Path,default=BASE/'state/editorial-soak.stop');a=parser.parse_args()
    if a.hours is None:
        if not 1<=a.days<=60:parser.error('days must be 1..60')
        with a.output.open('x',encoding='utf-8') as f:json.dump(fixture(a.days),f,ensure_ascii=False,indent=2)
    else:
        if not 0<a.hours<=168 or a.sample_seconds<5:parser.error('hours must be >0 and <=168; interval >=5 seconds')
        observe(a.output,a.hours,a.sample_seconds,a.stop_file)

if __name__=='__main__':main()
