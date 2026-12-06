import {createServer} from 'node:http';
import {migrate,runtime} from './db';
import {migrateSocialAccounts,oauthCallback} from './social-accounts';
import {migrateDelivery,serveDelivery} from './media-delivery';
import {request as httpRequest} from 'node:http';
const policy=`STT Social é um projeto pessoal de organização e publicação de mídias de viagem. Somente contas profissionais autorizadas pelo titular são conectadas. Tokens são criptografados, usados para publicar conteúdo aprovado e consultar métricas oficiais. Nenhum dado é vendido. O titular pode desconectar a conta e apagar suas credenciais pelo operador do NAS. Revogar a conexão no Instagram também impede acesso futuro. Publicações já feitas precisam ser gerenciadas no Instagram. Solicitações de exclusão podem ser realizadas pelo próprio titular na operação local do STT Social; não há cadastro público ou serviço para terceiros.`;
async function main(){await migrate();await migrateSocialAccounts();await migrateDelivery();
 const server=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Content-Security-Policy',"default-src 'none'; frame-ancestors 'none'");
  try{
   if(await serveDelivery(req,res))return;
   const url=new URL(req.url||'/','http://localhost');
   if(req.method==='GET'&&url.pathname==='/social/oauth/instagram/callback'){
    // No request URL or callback arguments are logged.
    if((req.url?.length??0)>10000||url.searchParams.getAll('state').length!==1||url.searchParams.getAll('code').length>1){res.writeHead(400);res.end('Invalid callback');return;}
    await oauthCallback(Object.fromEntries(url.searchParams));res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8'});res.end('Conta conectada ao STT Social. Publicações continuam desativadas. Pode fechar esta página.');return;
   }
   if(req.method==='GET'&&['/privacy','/terms','/data-deletion'].includes(url.pathname)){res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8'});res.end(policy);return;}
   if(/^\/(health|openapi\.json|docs|editorial|publications|publishing|publication-tools|social|jobs|renders|timelines|media)(\/|$)/.test(url.pathname)){res.writeHead(404);res.end();return;}
   if(process.env.WEB_UPSTREAM){const upstream=new URL(process.env.WEB_UPSTREAM);if(upstream.protocol!=='http:'||upstream.hostname!=='web'||upstream.port!=='3000'||!req.url?.startsWith('/')||req.url.startsWith('//')){res.writeHead(404);res.end();return;}
    res.removeHeader('Content-Security-Policy');const headers={...req.headers};for(const h of ['connection','proxy-connection','keep-alive','transfer-encoding','upgrade','trailer','te','authorization','x-forwarded-for','x-forwarded-proto','x-forwarded-host'])delete headers[h];headers['x-forwarded-proto']='https';headers['x-forwarded-host']=req.headers.host;headers['x-forwarded-for']=String(req.headers['cf-connecting-ip']||req.socket.remoteAddress||'unknown');
    const proxy=httpRequest({hostname:'web',port:3000,method:req.method,path:req.url,headers,timeout:120000},response=>{res.writeHead(response.statusCode||502,response.headers);response.pipe(res);});proxy.on('timeout',()=>proxy.destroy());proxy.on('error',()=>{if(!res.headersSent){res.writeHead(502);res.end('Dashboard temporarily unavailable');}else res.destroy();});req.on('aborted',()=>proxy.destroy());req.pipe(proxy);return;}
   res.writeHead(404);res.end();
  }catch{res.writeHead(400,{'Content-Type':'text/plain; charset=utf-8'});res.end('Operação não concluída. Consulte o operador do STT Social. Nenhum segredo foi exibido.');}
 });server.headersTimeout=15000;server.requestTimeout=120000;server.maxConnections=32;await new Promise<void>(resolve=>server.listen(Number(process.env.PUBLIC_PORT||3182),'0.0.0.0',resolve));
 const heartbeat=setInterval(()=>void runtime('publication-public',{lastSeen:new Date().toISOString()}).catch(()=>{}),5000);await runtime('publication-public',{lastSeen:new Date().toISOString()});
 process.on('SIGTERM',()=>{clearInterval(heartbeat);server.close(()=>process.exit(0));});console.log(JSON.stringify({event:'publication_public_ready',allowedRoutes:['oauth_callback','media_delivery','privacy','terms','data_deletion']}));
}
main().catch(()=>{console.error(JSON.stringify({event:'publication_public_start_failed'}));process.exit(1);});
