import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {androidBackupZip} from './pc-backup-fixture.mjs';
import {deflateRawSync} from 'node:zlib';
import {createPcStore,revision} from '../desktop/pc-store.mjs';
import {createPcHandler,validRemoteOrigin} from '../desktop/pc-server.mjs';
import {readPcBackup} from '../desktop/public/backup-reader.mjs';
import {emptyData} from '../web/model.mjs';
import {encryptData,decryptData} from '../web/vault.mjs';
const password='Fictional PC login password',phrase='Fictional vault passphrase',local='http://127.0.0.1:4180',remote='https://fictional-host.example-tail.ts.net:8443';
async function harness(t){
 const directory=await mkdtemp(join(tmpdir(),'mtcs-pc-test-'));t.after(()=>rm(directory,{recursive:true,force:true}));let now=Date.now();const store=createPcStore(directory);
 const make=()=>createPcHandler({directory,store,getRemoteOrigin:async()=>remote,clock:()=>now});let handler=make();
 const call=(path,{method='GET',body,cookie,csrf,origin,base=local,address='127.0.0.1'}={})=>handler(new Request(base+path,{method,headers:{...(body?{'Content-Type':'application/json',Origin:origin||base}:{}),...(cookie?{Cookie:cookie}:{}),...(csrf?{'X-MTCS-CSRF':csrf}:{})},...(body?{body:JSON.stringify(body)}:{})}),{remoteAddress:address});
 const login=async(base=local,setup=false)=>{const response=await call('/api/pc/'+(setup?'setup':'login'),{base,method:'POST',body:{password}});assert.equal(response.status,200,await response.clone().text());const cookie=response.headers.get('set-cookie').split(';')[0];const state=await (await call('/api/pc/session',{base,cookie})).json();return {cookie,csrf:state.csrf,base,header:response.headers.get('set-cookie')};};
 return {directory,store,call,login,advance:ms=>now+=ms,restart:()=>{handler=make();}};
}
test('PC owner setup is local-only, hashed, and sessions guard vault and HTML access',async t=>{
 const h=await harness(t);assert.equal((await h.call('/api/pc/vault')).status,401);assert.equal((await h.call('/')).status,303);
 assert.equal((await h.call('/api/pc/setup',{base:remote,method:'POST',body:{password}})).status,403);
 const auth=await h.login(local,true);assert.match(auth.header,/HttpOnly.*SameSite=Strict/);assert.doesNotMatch(await readFile(join(h.directory,'account.json'),'utf8'),new RegExp(password));
 assert.equal((await h.call('/api/pc/setup',{method:'POST',body:{password}})).status,409);
 const root=await h.call('/',auth);assert.equal(root.status,200);assert.match(await root.text(),/mtcs-storage.*pc/);
 assert.equal((await h.call('/api/pc/vault',auth)).status,200);
 assert.equal((await h.call('/api/pc/vault',{...auth,address:'192.0.2.1'})).status,403);
 assert.equal((await h.call('/api/pc/vault',{...auth,base:'http://attacker.example'})).status,403);
});
test('shared encrypted vault protects concurrent edits, survives restart, and supports logout',async t=>{
 const h=await harness(t);const pc=await h.login(local,true),phone=await h.login(remote);assert.match(phone.header,/Secure/);
 const data=emptyData();data.clients.push({id:'fictional-client',name:'Private Fictional Client'});const encrypted=await encryptData(data,phrase);
 const put=(auth,value,expected)=>h.call('/api/pc/vault',{...auth,method:'PUT',body:{encrypted:value,expectedRevision:expected}});
 assert.equal((await put(pc,encrypted,null)).status,200);
 const first=await (await h.call('/api/pc/vault',phone)).json();assert.equal(first.encrypted,encrypted);assert.equal(first.revision,revision(encrypted));
 const updated=await encryptData({...data,updatedAt:'2026-12-01T13:00:00Z'},phrase);
 assert.equal((await put(pc,updated,first.revision)).status,200);
 assert.equal((await put(phone,encrypted,first.revision)).status,409);assert.equal((await h.store.readVault()).encrypted,updated);
 assert.equal(await readFile(join(h.directory,'vault.previous.json'),'utf8'),encrypted);assert(!((await readFile(join(h.directory,'vault.json'),'utf8')).includes('Private Fictional Client')));
 assert.deepEqual(await decryptData((await h.store.readVault()).encrypted,phrase),{...data,updatedAt:'2026-12-01T13:00:00Z'});
 h.restart();assert.equal((await h.call('/api/pc/vault',pc)).status,401);const again=await h.login();assert.equal((await h.call('/api/pc/vault',again)).status,200);
 assert.equal((await h.call('/api/pc/logout',{...again,method:'POST',body:{}})).status,200);assert.equal((await h.call('/api/pc/vault',again)).status,401);
});
test('PC vault writes require the session CSRF token and exact origin',async t=>{
 const h=await harness(t),auth=await h.login(local,true),encrypted=await encryptData(emptyData(),phrase),body={encrypted,expectedRevision:null};
 assert.equal((await h.call('/api/pc/vault',{...auth,csrf:'bad',method:'PUT',body})).status,403);
 assert.equal((await h.call('/api/pc/vault',{...auth,origin:'https://attacker.example',method:'PUT',body})).status,403);
 assert.equal((await h.call('/api/pc/vault',{...auth,method:'PUT',body:{encrypted:'{"cases":[]}',expectedRevision:null}})).status,400);
 assert.equal((await h.call('/api/pc/vault',{...auth,method:'PUT',body:{encrypted}})).status,400);
 assert.equal((await h.call('/api/pc/vault',{...auth,method:'PUT',body})).status,200);
});
test('PC sessions expire and password attempts are throttled',async t=>{
 const h=await harness(t),auth=await h.login(local,true);h.advance(31*60*1000);assert.equal((await h.call('/api/pc/vault',auth)).status,401);
 for(let i=0;i<8;i++)assert.equal((await h.call('/api/pc/login',{method:'POST',body:{password:'incorrect'}})).status,401);
 assert.equal((await h.call('/api/pc/login',{method:'POST',body:{password}})).status,429);h.advance(16*60*1000);await h.login();
});
test('simultaneous PC writes retain exactly one winner',async t=>{
 const h=await harness(t),one=await encryptData(emptyData(),phrase),two=await encryptData(emptyData(),phrase);
 const results=await Promise.allSettled([h.store.writeVault(one,null),h.store.writeVault(two,null)]);assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(results.find(r=>r.status==='rejected').reason.status,409);
});
function backupZip(text,method=8){
 const name=Buffer.from('vault.json'),raw=Buffer.from(text),compressed=method===8?deflateRawSync(raw):raw;
 const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50);local.writeUInt16LE(method,8);local.writeUInt32LE(compressed.length,18);local.writeUInt32LE(raw.length,22);local.writeUInt16LE(name.length,26);
 const central=Buffer.alloc(46);central.writeUInt32LE(0x02014b50);central.writeUInt16LE(method,10);central.writeUInt32LE(compressed.length,20);central.writeUInt32LE(raw.length,24);central.writeUInt16LE(name.length,28);
 const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(1,8);end.writeUInt16LE(1,10);end.writeUInt32LE(central.length+name.length,12);end.writeUInt32LE(local.length+name.length+compressed.length,16);
 return new File([local,name,compressed,central,name,end],'MTCS-encrypted-complete-backup.zip');
}
test('Android ZIP metadata and JSON backups can be read without rewriting encrypted data',async()=>{
 const encrypted=await encryptData(emptyData(),phrase);
 assert.equal(await readPcBackup(new File([androidBackupZip(encrypted)],'android-backup.zip')),encrypted);
 for(const method of [0,8])assert.equal(await readPcBackup(backupZip(encrypted,method)),encrypted);
 assert.equal(await readPcBackup(new File([encrypted],'backup.json')),encrypted);
 await assert.rejects(readPcBackup(new File(['invalid'],'backup.zip')),/standard MTCS/);
 assert.equal(validRemoteOrigin(remote),true);assert.equal(validRemoteOrigin('http://fictional.ts.net'),false);assert.equal(validRemoteOrigin('https://example.com'),false);
});
