#!/usr/bin/env python3
"""Additive structured bridge; all MEGA operations reuse Phase 0 implementation."""
import fcntl,json,os,pathlib,re,sys,shutil
from storage import Toolkit,StorageError,cache_path,digest,now,atomic_json,safe_relative

def stat_many(tool, paths):
    # Validate every input before any network call; one parent listing serves all its files.
    groups={}
    for relative in paths:
        p=pathlib.PurePosixPath(safe_relative(relative))
        groups.setdefault(str(p.parent),[]).append((relative,p.name))
    result={}
    for parent, entries in groups.items():
        remote=tool.root if parent=='.' else tool.remote(parent)
        try:
            rows=json.loads(tool.run('lsjson',remote,'--files-only','--max-depth','1'))
        except StorageError as error:
            if error.code!=3:raise
            rows=[]
        names={}
        for row in rows:names.setdefault(row['Name'],[]).append(row)
        for relative,name in entries:
            found=names.get(name,[])
            if len(found)>1:raise StorageError('Duplicate remote names require manual resolution',6)
            result[relative]=found[0] if found else None
    return result

def main():
    os.umask(0o077)
    request=json.load(sys.stdin)
    tool=Toolkit()
    if request['operation']=='status':
        print(json.dumps(dict(usedBytes=tool.usage(),availableBytes=shutil.disk_usage(tool.cache).free,limitBytes=tool.limit)))
        return
    with (tool.base/'config/toolkit.lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX)
        operation=request['operation']
        if operation=='status':
            result=dict(usedBytes=tool.usage(),availableBytes=shutil.disk_usage(tool.cache).free,limitBytes=tool.limit)
        elif operation=='stat':
            result=stat_many(tool,request['paths'])
        elif operation=='list':
            folder=request['folder']
            if not isinstance(folder,str) or folder.split('/')[0] not in ('inbox','library','assets'):
                raise StorageError('Catalog listing path denied',2)
            remote=tool.remote(folder)
            rows=json.loads(tool.run('lsjson',remote,'--recursive','--files-only'))
            if len(rows)>5000:raise StorageError('Too many files; choose a narrower folder',2)
            files=[]
            seen=set()
            for row in rows:
                relative=row['Path']
                tool.remote(folder+'/'+relative)
                if relative in seen:raise StorageError('Duplicate remote names require manual resolution',6)
                seen.add(relative)
                files.append(dict(path=folder+'/'+relative,size=row['Size'],modified=row.get('ModTime')))
            result=dict(files=files)
        elif operation=='health':result=tool.health()
        else:
            job=request['jobId']
            if not isinstance(job,str) or not re.fullmatch(r'[a-zA-Z0-9_-]{1,100}',job):raise StorageError('Invalid job ID',2)
            reservations_file=tool.base/'config/reservations.json'
            records=json.loads(reservations_file.read_text()) if reservations_file.exists() else {}
            directory='processing/'+job
            job_path=cache_path(tool.cache,directory)
            if operation=='reserve':
                budget=int(request['bytes'])
                if budget<1:raise StorageError('Invalid reservation',2)
                if job in records:
                    if int(records[job]['bytes'])!=budget:raise StorageError('Reservation already exists with different budget',4)
                else:
                    tool.capacity(budget)
                    records[job]=dict(bytes=budget,directory=directory,createdAt=now())
                    atomic_json(reservations_file,records)
                job_path.mkdir(parents=True,exist_ok=True)
                result=dict(directory=str(job_path),reservedBytes=budget)
            elif operation=='release':
                # Release only after cache has actually been emptied.
                if job_path.exists() and any(p.is_file() for p in job_path.rglob('*')):raise StorageError('Unverified cache files retained; reservation kept',4)
                records.pop(job,None);atomic_json(reservations_file,records);result={'released':True}
            else:
                if job not in records:
                    if operation=='cleanup-retained':
                        print(json.dumps({'released':True,'removed':[],'retained':[]}));return
                    raise StorageError('No cache reservation for job',4)
                os.environ['STT_STORAGE_JOB_ID']=job
                if operation=='download':
                    local=directory+'/'+request['local'];tool.download(request['remote'],local);result={'path':str(cache_path(tool.cache,local))}
                elif operation=='upload':
                    local=directory+'/'+request['local'];tool.upload(local,request['remote']);result={'remote':request['remote'],'sha256':digest(cache_path(tool.cache,local))}
                elif operation in ('cleanup','cleanup-retained'):
                    receipts=json.loads(tool.receipts.read_text()) if tool.receipts.exists() else {}
                    names=[n for n in receipts if n.startswith(directory+'/')] if operation=='cleanup-retained' else [directory+'/'+n for n in request['files']]
                    # Recover only validated prefixes of a complete verified source.
                    for name in names:
                        local=cache_path(tool.cache,name)
                        receipt=receipts.get(name)
                        if not receipt or not local.is_file() or digest(local)!=receipt['sha256']:continue
                        partials=list(local.parent.glob(local.name+'.partial-*'))
                        if partials:
                            tool.verify(local,receipt['remote'])
                        for candidate in partials:
                            candidate=cache_path(tool.cache,str(candidate.relative_to(tool.cache)))
                            if not candidate.is_file() or candidate.stat().st_size>local.stat().st_size:continue
                            same=True
                            with candidate.open('rb') as partial,local.open('rb') as complete:
                                for block in iter(lambda:partial.read(1024*1024),b''):
                                    if complete.read(len(block))!=block:same=False;break
                            if same:candidate.unlink()
                    result=tool.cleanup(only=names)
                    if operation=='cleanup-retained':
                        scratch=cache_path(tool.cache,directory+'/scratch')
                        for generated in scratch.rglob('*'):
                            generated=cache_path(tool.cache,str(generated.relative_to(tool.cache)))
                            if generated.is_file():generated.unlink()
                        remaining=[str(p.relative_to(job_path)) for p in job_path.rglob('*') if p.is_file()]
                        if not remaining:
                            records.pop(job,None);atomic_json(reservations_file,records)
                        result.update(retained=remaining,released=not remaining)
                elif operation=='discard-derived':
                    # Internal, testable: only disposable derived files; never inputs or uploadable output.
                    removed=[]
                    for name in request['files']:
                        if not name.startswith('scratch/'):raise StorageError('Only scratch intermediates can be discarded',2)
                        p=cache_path(tool.cache,directory+'/'+name)
                        if p.is_file():p.unlink();removed.append(name)
                    result={'removed':removed}
                else:raise StorageError('Unknown operation',2)
        print(json.dumps(result,ensure_ascii=False))

if __name__=='__main__':
    try:main()
    except (StorageError,OSError,ValueError,KeyError) as error:
        print(json.dumps({'error':str(error),'code':getattr(error,'code',1)}),file=sys.stderr)
        sys.exit(getattr(error,'code',1))
