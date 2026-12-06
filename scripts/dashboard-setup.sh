#!/usr/bin/env sh
set -eu
CONFIG_DIR="${DASHBOARD_CONFIG_DIR:-/data/apps/stt-social/config/web}"
export CONFIG_DIR
python3 - <<'PY'
import os, json, hashlib, secrets, getpass, tempfile
directory=os.environ['CONFIG_DIR']
os.makedirs(directory,mode=0o700,exist_ok=True)
os.chmod(directory,0o700)
owner=int(os.environ.get('DASHBOARD_UID','1000'))
group=int(os.environ.get('DASHBOARD_GID','1000'))
if os.geteuid()==0: os.chown(directory,owner,group)
password=getpass.getpass('Nova senha do STT Social (mínimo 12 caracteres): ')
if len(password)<12: raise SystemExit('Senha muito curta. Nada foi alterado.')
if password!=getpass.getpass('Confirme a senha: '): raise SystemExit('Senhas diferentes. Nada foi alterado.')
salt=secrets.token_bytes(32)
result={'salt':salt.hex(),'hash':hashlib.scrypt(password.encode('utf-8'),salt=salt,n=16384,r=8,p=1,dklen=64).hex()}
fd,path=tempfile.mkstemp(prefix='.dashboard-auth-',dir=directory)
try:
    os.fchmod(fd,0o600)
    if os.geteuid()==0: os.fchown(fd,owner,group)
    with os.fdopen(fd,'w') as out:
        json.dump(result,out);out.flush();os.fsync(out.fileno())
    os.replace(path,os.path.join(directory,'dashboard-auth.json'))
finally:
    if os.path.exists(path): os.unlink(path)
print('Senha configurada. As sessões anteriores serão recusadas automaticamente.')
PY
