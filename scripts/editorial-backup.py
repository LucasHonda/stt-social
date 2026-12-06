#!/usr/bin/env python3
"""NAS-only encrypted snapshots; uses the shared Storage Toolkit, never raw rclone."""
import argparse, hashlib, json, os, pathlib, re, subprocess, sys, tarfile, uuid
BASE = pathlib.Path(__file__).resolve().parents[1]
COMPOSE = [str(BASE/'scripts/media-compose.sh')]
REMOTE = 'system/backups/'
EXCLUDE = {'backup-encryption-key','toolkit.lock','last-command','reservations.json','receipts.json'}
NODE = r'''
const fs=require('node:fs'), crypto=require('node:crypto'),{pipeline}=require('node:stream/promises');
(async()=>{let s='';for await(const b of process.stdin)s+=b;const r=JSON.parse(s),key=fs.readFileSync(r.key);
if(key.length!==32)throw Error('Invalid key');
if(r.encrypt){const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',key,iv);
fs.writeFileSync(r.output,Buffer.concat([Buffer.from('STTBKP01'),iv]),{mode:0o600,flag:'wx'});
await pipeline(fs.createReadStream(r.input),c,fs.createWriteStream(r.output,{flags:'a'}));fs.appendFileSync(r.output,c.getAuthTag());}
else {const fd=fs.openSync(r.input,'r'),size=fs.fstatSync(fd).size,head=Buffer.alloc(20),tag=Buffer.alloc(16);
if(size<36)throw Error('Truncated');fs.readSync(fd,head,0,20,0);fs.readSync(fd,tag,0,16,size-16);fs.closeSync(fd);
if(head.subarray(0,8).toString()!=='STTBKP01')throw Error('Invalid format');const d=crypto.createDecipheriv('aes-256-gcm',key,head.subarray(8));d.setAuthTag(tag);
await pipeline(fs.createReadStream(r.input,{start:20,end:size-17}),d,fs.createWriteStream(r.output,{mode:0o600,flags:'wx'}));}
})().catch(()=>{console.error('Backup cryptographic operation failed');process.exit(1)});
'''

def run(args, **kw):
    p=subprocess.run(args,stderr=subprocess.PIPE,**kw)
    if p.returncode: raise RuntimeError('Backup subprocess failed: '+pathlib.Path(args[0]).name)
    return p

def bridge(op, **kw):
    p=run([sys.executable,str(BASE/'scripts/media-storage.py')],input=json.dumps(dict(operation=op,**kw)).encode(),stdout=subprocess.PIPE)
    return json.loads(p.stdout)

def sha(path):
    h=hashlib.sha256()
    with path.open('rb') as f:
        for b in iter(lambda:f.read(1024*1024),b''): h.update(b)
    return h.hexdigest()

def crypt(source,target,encrypt):
    payload=dict(input=str(source),output=str(target),key=str(BASE/'config/backup-encryption-key'),encrypt=encrypt)
    run(COMPOSE+['exec','-T','api','node','-e',NODE],input=json.dumps(payload).encode(),stdout=subprocess.DEVNULL)

def bounded_process(args,target,maximum):
    with target.open('xb') as f:
        p=subprocess.Popen(args,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL)
        size=0
        try:
            while True:
                block=p.stdout.read(1024*1024)
                if not block:break
                size+=len(block)
                if size>maximum:raise RuntimeError('Snapshot exceeds reserved capacity; retained for operator review')
                f.write(block)
            if p.wait():raise RuntimeError('Database snapshot failed')
        finally:
            if p.poll() is None:p.kill();p.wait()

class BoundedWriter:
    def __init__(self,file,limit):self.file=file;self.limit=limit
    def write(self,data):
        if self.file.tell()+len(data)>self.limit:raise RuntimeError('Archive exceeds reserved capacity')
        return self.file.write(data)
    def tell(self):return self.file.tell()
    def flush(self):return self.file.flush()

def files():
    for top in ('config','state'):
        for p in sorted((BASE/top).rglob('*')):
            if p.is_symlink():raise RuntimeError('Snapshot source contains symlink')
            if p.is_file() and p.name not in EXCLUDE and not p.name.endswith('.tmp'):yield p

def validate_archive(path,maximum):
    total=0
    with tarfile.open(path,'r:') as archive:
        names=set()
        for member in archive:
            name=member.name;parts=pathlib.PurePosixPath(name).parts
            if member.islnk() or member.issym() or not member.isfile() or '\\' in name or not parts or '..' in parts or name.startswith('/') or name in names:
                raise RuntimeError('Unsafe archive entry')
            if name!='database.dump' and (parts[0] not in ('config','state') or len(parts)<2 or parts[-1] in EXCLUDE):raise RuntimeError('Unexpected snapshot entry')
            total+=member.size
            if total>maximum:raise RuntimeError('Snapshot expansion exceeds reserved capacity')
            names.add(name)
        if 'database.dump' not in names:raise RuntimeError('Missing database dump')
    return names

def main():
    os.umask(0o077)
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode',choices=['create','list','verify','restore-check'])
    parser.add_argument('--id',help='Backup ID returned by create')
    parser.add_argument('--reserve-mib',type=int,default=512,help='Shared reservation; refuses larger snapshots')
    parser.add_argument('--restore-database',action='store_true',help='Restore into a new temporary DB and drop only that DB')
    a=parser.parse_args()
    if a.restore_database and a.mode!='restore-check':raise RuntimeError('Restore flag requires restore-check')
    if a.mode=='list':
        run([sys.executable,str(BASE/'scripts/storage.py'),'list','system/backups']);return
    key=BASE/'config/backup-encryption-key'
    if a.mode=='create' and not key.exists():
        fd=os.open(key,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
        with os.fdopen(fd,'wb') as f:f.write(os.urandom(32));f.flush();os.fsync(f.fileno())
    if not key.is_file() or key.is_symlink() or key.stat().st_size!=32 or key.stat().st_mode&0o077:raise RuntimeError('Backup key must be a private 32-byte regular file (0600)')
    if a.mode!='create' and not a.id:raise RuntimeError('--id is required')
    backup=a.id or uuid.uuid4().hex
    if not re.fullmatch('[a-f0-9]{32}',backup):raise RuntimeError('Invalid backup ID')
    maximum=a.reserve_mib*1024*1024
    if maximum<16*1024*1024:raise RuntimeError('Reservation too small')
    job='backup-'+uuid.uuid4().hex
    root=pathlib.Path(bridge('reserve',jobId=job,bytes=maximum)['directory']);scratch=root/'scratch';scratch.mkdir(mode=0o700)
    cipher=root/'snapshot.aesgcm';plain=scratch/'snapshot.tar';dump=scratch/'database.dump';manifest=root/'manifest.json'
    remote=REMOTE+backup
    # On every failure retain the reservation; never erase an unverified remote/source.
    if a.mode=='create':
        sources=list(files());size=sum(p.stat().st_size for p in sources)
        if size>maximum//6:raise RuntimeError('Configuration/state too large for reservation')
        bounded_process(COMPOSE+['exec','-T','postgres','pg_dump','-U','stt_social','-Fc','stt_social'],dump,maximum//6-size)
        with plain.open('xb') as target:
            with tarfile.open(fileobj=BoundedWriter(target,maximum//4),mode='w|') as archive:
                archive.add(dump,arcname='database.dump',recursive=False)
                for p in sources:archive.add(p,arcname=str(p.relative_to(BASE)).replace('\\','/'),recursive=False)
        if plain.stat().st_size>maximum//4:raise RuntimeError('Archive exceeds reservation')
        original=sha(plain);crypt(plain,cipher,True)
        checked=scratch/'checked.tar';crypt(cipher,checked,False)
        if sha(checked)!=original:raise RuntimeError('Authenticated decrypt verification failed')
        validate_archive(checked,maximum//3)
        manifest.write_text(json.dumps(dict(schemaVersion=1,id=backup,algorithm='AES-256-GCM',sha256=sha(cipher),bytes=cipher.stat().st_size)),encoding='utf-8')
        for p in (plain,checked,dump):p.unlink()
        bridge('upload',jobId=job,local='snapshot.aesgcm',remote=remote+'/snapshot.aesgcm')
        bridge('upload',jobId=job,local='manifest.json',remote=remote+'/manifest.json')
    else:
        bridge('download',jobId=job,local='manifest.json',remote=remote+'/manifest.json')
        meta=json.loads(manifest.read_text())
        if meta.get('id')!=backup or meta.get('schemaVersion')!=1:raise RuntimeError('Invalid manifest')
        if int(meta['bytes'])*4>maximum:raise RuntimeError('Reservation insufficient for restore verification')
        bridge('download',jobId=job,local='snapshot.aesgcm',remote=remote+'/snapshot.aesgcm')
        if sha(cipher)!=meta['sha256']:raise RuntimeError('Ciphertext hash mismatch')
        crypt(cipher,plain,False);validate_archive(plain,maximum//3)
        with tarfile.open(plain,'r:') as archive:
            with archive.extractfile('database.dump') as source,dump.open('xb') as target:
                while True:
                    block=source.read(1024*1024)
                    if not block:break
                    target.write(block)
        with dump.open('rb') as source:run(COMPOSE+['exec','-T','postgres','pg_restore','--list'],stdin=source,stdout=subprocess.DEVNULL)
        if a.restore_database:
            name='stt_social_restore_'+uuid.uuid4().hex[:8]
            run(COMPOSE+['exec','-T','postgres','createdb','-U','stt_social',name])
            try:
                with dump.open('rb') as source:run(COMPOSE+['exec','-T','postgres','pg_restore','-U','stt_social','--exit-on-error','--no-owner','-d',name],stdin=source,stdout=subprocess.DEVNULL)
                run(COMPOSE+['exec','-T','postgres','psql','-U','stt_social','-d',name,'-c','SELECT count(*) FROM information_schema.tables WHERE table_schema=\'public\''],stdout=subprocess.DEVNULL)
            finally:run(COMPOSE+['exec','-T','postgres','dropdb','-U','stt_social',name])
    result=bridge('cleanup-retained',jobId=job)
    print(json.dumps(dict(id=backup,operation=a.mode,verified=True,temporaryDatabaseRestored=a.restore_database,cleanup=result)))

if __name__=='__main__':
    try:main()
    except Exception as error:
        print(json.dumps(dict(error=str(error),action='Inspect backup reservation; no production restore or original deletion performed')),file=sys.stderr);sys.exit(1)
