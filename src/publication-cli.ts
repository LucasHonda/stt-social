import fs from 'node:fs';
type Api=(path:string,method?:string,body?:unknown)=>Promise<any>;
export async function publicationCli(args:string[],api:Api){
 const [command,sub]=args;const option=(name:string)=>{const i=args.indexOf('--'+name);return i<0?undefined:args[i+1];};
 const id=option('id'),account=option('account');
 const confirmation=async()=>{if(!args.includes('--confirm'))throw new Error('Explicit --confirm required. Review publication preview first.');const p=await api('/publications/'+id+'/status');if(option('hash')!==p.plan_hash||Number(option('version'))!==p.version)throw new Error('Use --hash and --version from the reviewed preview');return {confirm:true,version:p.version,planHash:p.plan_hash};};
 if(command==='instagram'){
  if(sub==='connect')return api('/social/accounts/instagram/connect','POST',{});
  if(sub==='accounts')return api('/social/accounts');
  if(['profile','capabilities','permissions','limits'].includes(sub))return api('/social/accounts/'+account+'/'+sub);
  if(['refresh','disconnect','validate'].includes(sub))return api('/social/accounts/'+account+'/'+sub,'POST',{});
 }
 if(command==='publishing'){
  if(sub==='settings')return api('/publishing/settings');
  if(sub==='pause')return api('/publishing/pause','POST',{accountId:account});
  if(sub==='resume'){if(!args.includes('--confirm'))throw new Error('Explicit --confirm required');return api('/publishing/resume','POST',{confirm:true,mode:option('mode')||'TEST',accountId:account});}
 }
 if(command==='publication'){
  if(['validate','dry-run','draft'].includes(sub)){const plan=JSON.parse(fs.readFileSync(option('file')!,'utf8'));return api('/publications/'+(sub==='draft'?'drafts':sub),'POST',plan);}
  if(sub==='update')return api('/publications/drafts/'+id,'PATCH',JSON.parse(fs.readFileSync(option('file')!,'utf8')));
  if(sub==='history'||sub==='drafts')return api('/publications/'+sub+'?limit='+(option('limit')||20)+'&offset='+(option('offset')||0));
  if(['preview','status','result','logs','insights'].includes(sub))return api('/publications/'+id+'/'+sub);
  if(['reject','cancel','reconcile','cleanup'].includes(sub))return api('/publications/'+id+'/'+sub,'POST',{});
  if(sub==='approve'||sub==='publish')return api('/publications/'+id+'/'+sub,'POST',await confirmation());
  if(sub==='schedule'||sub==='reschedule')return api('/publications/'+id+'/'+sub,'POST',{...await confirmation(),scheduledAt:option('at'),timezone:option('timezone')});
 }
 throw new Error('Commands: instagram connect/accounts/profile/capabilities/permissions/limits/validate/refresh/disconnect; publication validate/dry-run/draft/update/preview/approve/publish/schedule/reschedule/cancel/reconcile/status/result/logs/history/insights; publishing settings/pause/resume. Approve/publish require --confirm --version N --hash HASH.');
}
