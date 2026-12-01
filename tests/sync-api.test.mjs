import test from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,rm,readFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {createPcHandler} from '../desktop/pc-server.mjs';import {createPcStore} from '../desktop/pc-store.mjs';import {encryptData} from '../web/vault.mjs';import {emptyData} from '../web/model.mjs';
const android='https://appassets.androidplatform.net',origin='https://fictional.demo.ts.net:8443',password='Fictional PC password';
test('Android pairing survives server restart, permits encrypted sync only, and can be revoked',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'mtcs-pair-'));t.after(()=>rm(directory,{recursive:true,force:true}));const store=createPcStore(directory);await store.setup(password);let handler=createPcHandler({directory,store,getRemoteOrigin:()=>origin});
 const call=(path,{method='GET',body,token,from=android,base=origin}={})=>handler(new Request(base+path,{method,headers:{Origin:from,...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})}));
 let response=await call('/api/sync/pair',{method:'OPTIONS'});assert.equal(response.status,204);assert.equal(response.headers.get('access-control-allow-origin'),android);
 assert.equal((await call('/api/sync/pair',{method:'POST',body:{password},from:'https://attacker.example'})).status,403);
 assert.equal((await call('/api/sync/pair',{method:'POST',body:{password},base:'http://127.0.0.1:4180'})).status,403);
 response=await call('/api/sync/pair',{method:'POST',body:{password,name:'Fictional phone'}});assert.equal(response.status,200);const paired=await response.json();assert(!((await readFile(join(directory,'sync-devices.json'),'utf8')).includes(paired.token)));
 assert.equal((await call('/api/sync/vault')).status,401);handler=createPcHandler({directory,store,getRemoteOrigin:()=>origin});assert.equal((await call('/api/sync/vault',{token:paired.token})).status,200);
 const encrypted=await encryptData(emptyData(),'Fictional vault phrase');response=await call('/api/sync/vault',{method:'PUT',token:paired.token,body:{encrypted,expectedRevision:null}});assert.equal(response.status,200);assert.equal((await store.readVault()).encrypted,encrypted);
 assert.equal((await call('/api/sync/vault',{method:'PUT',token:paired.token,body:{encrypted,expectedRevision:null}})).status,409);
 const secondResponse=await call('/api/sync/pair',{method:'POST',body:{password,name:'Second fictional device'}}),second=await secondResponse.json();
 const local='http://127.0.0.1:4180',login=await handler(new Request(local+'/api/pc/login',{method:'POST',headers:{Origin:local,'Content-Type':'application/json'},body:JSON.stringify({password})})),cookie=login.headers.get('set-cookie').split(';')[0];
 const owner=await (await handler(new Request(local+'/api/pc/session',{headers:{Cookie:cookie}}))).json(),listed=await (await handler(new Request(local+'/api/pc/devices',{headers:{Cookie:cookie}}))).json();assert.equal(listed.devices.length,2);assert(listed.devices.every(device=>!('hash'in device)));
 assert.equal((await handler(new Request(local+'/api/pc/devices',{method:'POST',headers:{Cookie:cookie,Origin:local,'Content-Type':'application/json','X-MTCS-CSRF':owner.csrf},body:JSON.stringify({id:second.id})}))).status,200);assert.equal((await call('/api/sync/vault',{token:second.token})).status,401);
 assert.equal((await call('/api/sync/disconnect',{method:'POST',token:paired.token,body:{}})).status,200);assert.equal((await call('/api/sync/vault',{token:paired.token})).status,401);
});
