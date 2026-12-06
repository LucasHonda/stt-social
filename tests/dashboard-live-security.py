"""Actual HTTPS/BFF checks; prints statuses only, never cookies/credentials."""
import json,os,pathlib,requests
base='https://social.sttsoft.com.br'
credential=pathlib.Path(os.environ.get('DASHBOARD_ACCESS_FILE',str(pathlib.Path.home()/'.codex/stt-social-dashboard-access.txt'))).read_text(encoding='utf-8').split('Senha: ',1)[1].strip()
result={'target':base,'mocked':False,'checks':{}}
def check(name,condition):
    result['checks'][name]=bool(condition)
    assert condition,name
s=requests.Session()
check('unauthenticated_bff_401',s.get(base+'/api/editorial/projects',timeout=30).status_code==401)
check('direct_internal_routes_denied',all(s.get(base+p,timeout=30).status_code==404 for p in ['/editorial/projects','/health','/openapi.json','/jobs']))
r=s.post(base+'/api/auth/login',json={'password':credential},headers={'Origin':base},timeout=30)
check('real_login',r.status_code==200)
check('secure_httpOnly_strict_cookies',all('secure' in x.lower() and 'httponly' in x.lower() and 'samesite=strict' in x.lower() for x in r.raw.headers.getlist('Set-Cookie')))
csrf=s.get(base+'/api/auth/session',timeout=30).json()['csrf']
for name,url in [('projects','projects'),('overview','overview'),('library','media?limit=2'),('activity','activity'),('calendar','calendar'),('settings','settings'),('claude_status','claude/status'),('claude_history','claude/history')]:
    response=s.get(base+'/api/editorial/'+url,timeout=90);check('authenticated_'+name,response.status_code==200)
    check('private_no_store_'+name,'no-store' in response.headers.get('Cache-Control',''))
check('mutation_without_csrf_denied',s.post(base+'/api/editorial/projects',json={},headers={'Origin':base},timeout=30).status_code==403)
check('forged_origin_denied',s.post(base+'/api/editorial/projects',json={},headers={'Origin':'https://example.org','X-CSRF-Token':csrf},timeout=30).status_code==403)
check('arbitrary_upstream_denied',s.get(base+'/api/http://example.org',timeout=30).status_code in [400,404])
check('bad_pagination_denied',s.get(base+'/api/editorial/media?limit=99999',timeout=30).status_code==400)
check('legal_page_public',s.get(base+'/privacy',timeout=30).status_code==200)
out=pathlib.Path(__file__).parent/'final-dashboard-security.json';out.write_text(json.dumps(result,indent=2),encoding='utf-8');print(json.dumps(result))
