#!/usr/bin/env python3
"""Apply ONLY the explicitly authorized social ingress; restore shared config on regression."""
import pathlib,re,json,subprocess,hashlib,os,time,datetime,http.client,ssl,concurrent.futures,tempfile,sys
BASE=pathlib.Path('/data/apps/stt-social');CONFIG=pathlib.Path('/etc/cloudflared/config.yml')
def probe(host,origin=None):
    try:
        if origin:
            from urllib.parse import urlsplit
            u=urlsplit(origin);c=http.client.HTTPConnection(u.hostname,u.port,timeout=12) if u.scheme=='http' else http.client.HTTPSConnection(u.hostname,u.port,timeout=12,context=ssl.create_default_context())
        else:c=http.client.HTTPSConnection(host,timeout=12,context=ssl.create_default_context())
        c.request('GET','/',headers={'Host':host});r=c.getresponse();status=r.status;r.read(512);c.close();return {'status':status,'connected':True}
    except Exception as e:return {'status':None,'connected':False,'error':type(e).__name__}
def inspect_routes(text):
    routes=[]
    for m in re.finditer(r'(?m)^- hostname: ([^\s]+)\n  service: (https?://[^\s]+)',text):
        if m[1] not in {x[0] for x in routes}:routes.append((m[1],m[2]))
    return routes
def snapshot(routes):
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        values=list(pool.map(lambda r:(r[0],{'public':probe(r[0]),'origin':probe(*r)}),routes))
    return dict(values)
def install(data,mode,uid,gid):
    fd,tmp=tempfile.mkstemp(prefix='.stt-social-',dir=CONFIG.parent)
    try:
        os.fchmod(fd,mode);os.fchown(fd,uid,gid)
        with os.fdopen(fd,'wb') as f:f.write(data);f.flush();os.fsync(f.fileno())
        os.replace(tmp,CONFIG)
    finally:
        if os.path.exists(tmp):os.unlink(tmp)
def main():
    os.umask(0o077);raw=CONFIG.read_bytes();text=raw.decode();routes=inspect_routes(text)
    if len(routes)<20:raise RuntimeError('Unexpected shared ingress shape')
    if 'hostname: social.sttsoft.com.br' in text:raise RuntimeError('Social already present; inspect rather than overwrite')
    catch=re.search(r'(?m)^- service: http_status:404\s*$',text)
    if not catch:raise RuntimeError('Expected catch-all missing')
    rule='- hostname: social.sttsoft.com.br\n  service: http://127.0.0.1:3182\n';candidate=(text[:catch.start()]+rule+text[catch.start():]).encode()
    stamp=datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%SZ');directory=BASE/'state'/('tunnel-final-'+stamp);directory.mkdir(mode=0o700)
    backup=directory/'config-before.yml';backup.write_bytes(raw);candidate_file=directory/'config-candidate.yml';candidate_file.write_bytes(candidate)
    subprocess.run(['cloudflared','tunnel','--config',str(candidate_file),'ingress','validate'],check=True,capture_output=True)
    before=snapshot(routes);(directory/'connectivity-before.json').write_text(json.dumps(before,indent=2))
    evidence={'at':stamp,'authorization':'User explicitly approved controlled restart in current chat','routesBefore':len(routes),'beforeHash':hashlib.sha256(raw).hexdigest(),'candidateHash':hashlib.sha256(candidate).hexdigest(),'estimatedInterruption':'Connection reconnection may take up to tens of seconds; active long-lived streams can reconnect','backup':str(backup),'validated':True,'applied':False,'rollback':False}
    if '--apply' not in sys.argv:
        (directory/'result.json').write_text(json.dumps(evidence,indent=2));print(json.dumps(evidence));return
    if os.getuid()!=0:raise RuntimeError('Apply requires authorized sudo')
    if CONFIG.read_bytes()!=raw:raise RuntimeError('Concurrent config modification detected')
    tunnel=re.search(r'(?m)^tunnel:\s*([a-f0-9-]{36})\s*$',text)
    if not tunnel:raise RuntimeError('Expected tunnel identity missing')
    dns=subprocess.run(['sudo','-u','honda','-H','cloudflared','tunnel','--origincert','/home/honda/.cloudflared/cert.pem','route','dns',tunnel[1],'social.sttsoft.com.br'],capture_output=True,timeout=60)
    if dns.returncode:raise RuntimeError('Social DNS route creation failed (provider details suppressed)')
    evidence['dnsRouteCreated']=True;st=CONFIG.stat();start=time.monotonic()
    try:
        install(candidate,st.st_mode&0o777,st.st_uid,st.st_gid);subprocess.run(['systemctl','restart','cloudflared'],check=True,timeout=90);evidence['restartSeconds']=round(time.monotonic()-start,3)
        subprocess.run(['systemctl','is-active','--quiet','cloudflared'],check=True)
        after=snapshot(routes);regressions=[]
        for host,old in before.items():
            for scope in ['public','origin']:
                a,b=old[scope],after[host][scope]
                if a['connected'] and a['status']<500 and (not b['connected'] or b['status']>=500):regressions.append(host+':'+scope)
        if regressions:
            time.sleep(5);after=snapshot(routes);regressions=[x for x in regressions if not after[x.split(':')[0]][x.split(':')[1]]['connected'] or after[x.split(':')[0]][x.split(':')[1]]['status']>=500]
        (directory/'connectivity-after.json').write_text(json.dumps(after,indent=2));evidence['regressions']=regressions
        if regressions:raise RuntimeError('Previously reachable services regressed')
        evidence['socialPublic']=probe('social.sttsoft.com.br');evidence['applied']=True
    except Exception as e:
        install(raw,st.st_mode&0o777,st.st_uid,st.st_gid);subprocess.run(['systemctl','restart','cloudflared'],check=True,timeout=90);evidence['rollback']=True;evidence['error']=str(e);evidence['dnsRollbackNote']='Only the newly created social CNAME can remain; original ingress restored and social returns catch-all404.'
    finally:
        (directory/'result.json').write_text(json.dumps(evidence,indent=2));os.chown(directory,1000,1000)
        for p in directory.iterdir():os.chown(p,1000,1000);os.chmod(p,0o600)
        print(json.dumps(evidence))
    if evidence['rollback']:raise SystemExit(1)
if __name__=='__main__':main()
