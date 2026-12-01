import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {join,resolve,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes} from 'node:crypto';
import {createSyncApi} from './sync-api.mjs';
import {createPcStore,PcError,MAX_VAULT} from './pc-store.mjs';
const root=resolve(import.meta.dirname,'..'),VERSION='0.1.1-alpha';
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.webmanifest':'application/manifest+json'};
const safeHeaders={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'; frame-src 'none'"};
const reply=(value,status=200,extra={})=>new Response(typeof value==='string'?value:JSON.stringify(value),{status,headers:{...safeHeaders,'Content-Type':typeof value==='string'?'text/plain; charset=utf-8':'application/json',...extra}});
const token=()=>randomBytes(32).toString('base64url');
export function validRemoteOrigin(value){try{const url=new URL(value);return url.protocol==='https:'&&url.hostname.endsWith('.ts.net')&&!url.username&&!url.password&&url.pathname==='/'&&!url.search&&!url.hash&&url.origin===value;}catch{return false;}}
export async function remoteOriginFrom(directory){try{const config=JSON.parse(await readFile(join(directory,'pc-config.json'),'utf8'));return validRemoteOrigin(config.remoteOrigin)?config.remoteOrigin:null;}catch(error){if(error.code==='ENOENT')return null;throw error;}}
export function createPcHandler({directory,port=4180,store=createPcStore(directory),clock=Date.now,getRemoteOrigin=()=>remoteOriginFrom(directory),webRoot=join(root,'web')}={}){
 const syncApi=createSyncApi({directory,store,clock});
 const localOrigin='http://127.0.0.1:'+port,sessions=new Map(),failures=new Map();
 const cookieName='mtcs_pc_session';let authQueue=Promise.resolve();
 const serializedAuth=action=>{const result=authQueue.then(action);authQueue=result.catch(()=>{});return result;};
 const parseBody=async(request,limit)=>{
  if(!request.headers.get('content-type')?.startsWith('application/json'))throw new PcError(415,'Expected JSON.');
  let size=0,chunks=[];
  if(request.body)for await(const chunk of request.body){size+=chunk.byteLength;if(size>limit)throw new PcError(413,'Request is too large.');chunks.push(Buffer.from(chunk));}
  try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw new PcError(400,'Invalid JSON request.');}
 };
 return async function handle(request,{remoteAddress='127.0.0.1'}={}){
  let cors={};
  try{
   // The listener and its HTTPS reverse proxy communicate only over loopback.
   if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(remoteAddress))throw new PcError(403,'Use the private HTTPS phone address.');
   const url=new URL(request.url),remoteOrigin=await getRemoteOrigin();
   const isLocal=url.origin===localOrigin;
   if(!isLocal&&(!validRemoteOrigin(remoteOrigin)||url.origin!==remoteOrigin))throw new PcError(403,'This MTCS address is not configured.');
   const secure=url.protocol==='https:';
   const cookie=(value,age)=>`${cookieName}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${secure?'; Secure':''}`;
   const sessionId=request.headers.get('cookie')?.split(';').map(s=>s.trim()).find(s=>s.startsWith(cookieName+'='))?.slice(cookieName.length+1);
   for(const [id,entry] of sessions)if(clock()-entry.last>30*60*1000||clock()-entry.created>12*60*60*1000)sessions.delete(id);
   const session=sessions.get(sessionId);
   if(session)session.last=clock();
   const writable=()=>{
    if(request.headers.get('origin')!==url.origin||!['same-origin','none',null].includes(request.headers.get('sec-fetch-site')))throw new PcError(403,'Open MTCS directly before making changes.');
   };
   const authenticated=()=>{if(!session)throw new PcError(401,'Sign in to the PC client again.');};
   const mutating=()=>{authenticated();writable();if(request.headers.get('x-mtcs-csrf')!==session.csrf)throw new PcError(403,'Refresh this MTCS page before making changes.');};
   if(url.pathname==='/api/pc/session'&&request.method==='GET')return reply({configured:await store.configured(),authenticated:!!session,csrf:session?.csrf||null,local:isLocal,remoteOrigin,version:VERSION});
   if(['/api/pc/setup','/api/pc/login'].includes(url.pathname)&&request.method==='POST'){
    writable();const body=await parseBody(request,4096);
    return await serializedAuth(async()=>{
     const limitKey='owner';const attempts=failures.get(limitKey);if(attempts&&attempts.until>clock()&&attempts.count>=8)throw new PcError(429,'Too many sign-in attempts. Wait 15 minutes and try again.');
     if(url.pathname.endsWith('/setup')){if(!isLocal)throw new PcError(403,'Create the PC login on the Windows PC first.');await store.setup(body.password);}
     else if(!await store.verifyPassword(body.password)){
      const next=attempts&&attempts.until>clock()?attempts:{count:0,until:clock()+15*60*1000};next.count++;failures.set(limitKey,next);throw new PcError(401,'Incorrect PC login password.');
     }
     failures.delete(limitKey);if(sessionId)sessions.delete(sessionId);
     if(sessions.size>=16)sessions.delete(sessions.keys().next().value);
     const id=token();sessions.set(id,{csrf:token(),created:clock(),last:clock()});
     return reply({ok:true},200,{'Set-Cookie':cookie(id,12*60*60)});
    });
   }
   if(url.pathname==='/api/pc/logout'&&request.method==='POST'){mutating();sessions.delete(sessionId);return reply({ok:true},200,{'Set-Cookie':cookie('',0)});}
   if(url.pathname==='/api/pc/devices'){
    authenticated();if(request.method==='GET')return reply({devices:await syncApi.list()});
    if(request.method==='POST'){mutating();return reply(await syncApi.revoke((await parseBody(request,4096)).id));}
    throw new PcError(405,'Method not allowed.');
   }
   if(url.pathname.startsWith('/api/sync/')){
    if(isLocal||!secure)throw new PcError(403,'Use the configured private HTTPS phone address for pairing.');
    cors=syncApi.cors(request);
    if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{...safeHeaders,...cors}});
    if(url.pathname==='/api/sync/pair'&&request.method==='POST')return reply(await syncApi.pair(await parseBody(request,4096)),200,cors);
    const device=await syncApi.authorize(request);
    if(url.pathname==='/api/sync/disconnect'&&request.method==='POST')return reply(await syncApi.revoke(device.id),200,cors);
    if(url.pathname==='/api/sync/vault'&&request.method==='GET')return reply(await store.readVault(),200,cors);
    if(url.pathname==='/api/sync/vault'&&request.method==='PUT'){const body=await parseBody(request,syncApi.maxBody);return reply(await store.writeVault(body.encrypted,body.expectedRevision),200,cors);}
    throw new PcError(404,'Not found.');
   }
   if(url.pathname==='/api/pc/vault'){
    authenticated();if(request.method==='GET')return reply(await store.readVault());
    if(request.method==='PUT'){mutating();const body=await parseBody(request,MAX_VAULT+16384);return reply(await store.writeVault(body.encrypted,body.expectedRevision));}
    throw new PcError(405,'Method not allowed.');
   }
   // Keep optional desktop PDF/OCR and Gmail integrations explicitly separate.
   if(url.pathname.startsWith('/api/')||url.pathname.startsWith('/oauth/')){authenticated();throw new PcError(501,'This first PC client supports case tracking, attempts and affidavits. Use Android for Gmail and OCR intake, then transfer an encrypted backup.');}
   if(!['GET','HEAD'].includes(request.method))throw new PcError(405,'Method not allowed.');
   if(url.pathname==='/service-worker.js')return new Response("self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',event=>event.waitUntil(Promise.all([caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('mtcs-static-')).map(k=>caches.delete(k)))),self.registration.unregister(),self.clients.claim()])));",{headers:{...safeHeaders,'Content-Type':'text/javascript'}});
   if(url.pathname==='/pc/login'||url.pathname.startsWith('/pc/')){
    const file=url.pathname==='/pc/login'?'login.html':url.pathname.slice(4);
    if(!['login.html','login.js','login.css','pc-client.mjs','backup-reader.mjs'].includes(file))throw new PcError(404,'Not found.');
    return new Response(await readFile(join(import.meta.dirname,'public',file)),{headers:{...safeHeaders,'Content-Type':MIME[extname(file)]||'application/octet-stream'}});
   }
   if(!session)return reply('',303,{Location:'/pc/login'});
   const file=url.pathname==='/'?'index.html':decodeURIComponent(url.pathname.slice(1));
   // All web assets currently live in this one directory. No arbitrary paths.
   if(!/^[A-Za-z0-9_.-]+$/.test(file)||file.startsWith('.'))throw new PcError(404,'Not found.');
   let contents=await readFile(join(webRoot,file));
   if(file==='index.html'){
    contents=contents.toString().replace('<head>','<head>\n<meta name="mtcs-storage" content="pc">').replace('</body>','<script type="module" src="/pc/pc-client.mjs"></script></body>')
     .replace('Your assignments. One place. Less to remember.','PC command center · Private phone access')
     .replace('Your case metadata is encrypted using your passphrase. Keep an encrypted backup. Optional private PC synchronization is configured in Security & backup.','Unlock the shared PC vault with its passphrase. Changes are stored encrypted on your PC. Keep an encrypted backup.')
     .replace('Local-only vault','Shared PC vault');
   }
   return new Response(request.method==='HEAD'?null:contents,{headers:{...safeHeaders,'Content-Type':MIME[extname(file)]||'application/octet-stream'}});
  }catch(error){if(error instanceof PcError)return reply({error:error.message},error.status,cors);if(error.code==='ENOENT')return reply({error:'Not found.'},404);return reply({error:'The PC could not complete this request. Check the MTCS PC window.'},500,cors);}
 };
}

export async function startPcServer({directory,port=4180,openBrowser=false}={}){
 await mkdir(directory,{recursive:true,mode:0o700});const handler=createPcHandler({directory,port});
 const server=createServer(async(req,res)=>{
  try{
   const authority=req.headers.host||'';
   if(!/^[A-Za-z0-9.:-]+$/.test(authority)){res.writeHead(400).end();return;}
   const scheme=authority===`127.0.0.1:${port}`?'http':'https';
   const request=new Request(`${scheme}://${authority}${req.url}`,{method:req.method,headers:req.headers,...(!['GET','HEAD'].includes(req.method)?{body:req,duplex:'half'}:{})});
   const response=await handler(request,{remoteAddress:req.socket.remoteAddress});
   res.writeHead(response.status,Object.fromEntries(response.headers));
   if(response.body)for await(const chunk of response.body){if(res.destroyed)break;res.write(chunk);}res.end();
  }catch{if(!res.headersSent)res.writeHead(500,{'Cache-Control':'no-store'});res.end();}
 });
 server.requestTimeout=90_000;server.headersTimeout=15_000;
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
 const url=`http://127.0.0.1:${port}`;
 console.log(`MTCS PC Client ${VERSION}\nOpen on this PC: ${url}\nKeep this window open while using MTCS. Press Ctrl+C to stop.\nRecords are stored outside this application folder.`);
 if(openBrowser&&process.platform==='win32'){const {spawn}=await import('node:child_process');spawn('rundll32.exe',['url.dll,FileProtocolHandler',url],{stdio:'ignore',windowsHide:true}).on('error',()=>{});}
 return server;
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])){
 const directory=process.env.MTCS_PC_DATA||join(process.env.LOCALAPPDATA||process.env.XDG_DATA_HOME||process.cwd(),'MTCS-PC');
 startPcServer({directory,openBrowser:process.argv.includes('--open')}).catch(error=>{console.error(error.code==='EADDRINUSE'?'MTCS is already running, or port 4180 is in use. Open http://127.0.0.1:4180 or close the other service.':'MTCS could not start. Check the application folder and Windows permissions.');process.exitCode=1;});
}
