import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {createRequire} from 'node:module';
import {request as httpRequest} from 'node:http';
import {startPcServer} from '../desktop/pc-server.mjs';
import {decryptData,encryptData} from '../web/vault.mjs';
import {emptyData} from '../web/model.mjs';
import {androidBackupZip} from './pc-backup-fixture.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.MTCS_PLAYWRIGHT||'playwright');
const local='http://127.0.0.1:4188',remote='https://fictional-host.example-tail.ts.net:8443',password='Fictional PC login password',phrase='Fictional vault passphrase';
const directory=await mkdtemp(join(tmpdir(),'mtcs-pc-browser-'));await writeFile(join(directory,'pc-config.json'),JSON.stringify({remoteOrigin:remote}));
const server=await startPcServer({directory,port:4188}),browser=await chromium.launch({executablePath:process.env.MTCS_CHROME});
const desktop=await browser.newContext({viewport:{width:1365,height:900},serviceWorkers:'block'}),phone=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});let connected=true;
try{
 // Stand in for the TLS reverse proxy while exercising the real HTTP listener.
 await phone.route('**/*',async route=>{
  const original=route.request(),url=new URL(original.url());
  if(!connected&&url.pathname.startsWith('/api/'))return route.abort('failed');
  const headers={...await original.allHeaders(),host:new URL(remote).host};delete headers['content-length'];
  try{
   const result=await new Promise((resolve,reject)=>{
    const outgoing=httpRequest(local+url.pathname+url.search,{method:original.method(),headers},incoming=>{
     const chunks=[];incoming.on('data',chunk=>chunks.push(chunk));incoming.on('end',()=>resolve({status:incoming.statusCode,headers:incoming.headers,body:Buffer.concat(chunks)}));
    });outgoing.on('error',reject);outgoing.end(original.postDataBuffer());
   });
   for(const header of ['transfer-encoding','connection','keep-alive','content-length'])delete result.headers[header];
   for(const [name,value]of Object.entries(result.headers))if(Array.isArray(value))result.headers[name]=value.join('\n');
   await route.fulfill(result);
  }catch(error){console.error('PROXY_TEST_ERROR',error.message);await route.abort('failed');}
 });
 const pc=await desktop.newPage(),mobile=await phone.newPage(),errors=[];for(const page of [pc,mobile]){page.setDefaultTimeout(10000);page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.accept());}
 await pc.goto(local);await pc.getByRole('heading',{name:'Set up your PC login'}).waitFor();await pc.locator('#password').fill(password);await pc.locator('#confirm').fill(password);await pc.getByRole('button',{name:'Create PC login'}).click();await pc.locator('#vaultScreen').waitFor({state:'visible'});
 const unlock=async(page,create=false)=>{await page.locator('#vaultPass').fill(phrase);if(create)await page.locator('#vaultConfirm').fill(phrase);await page.locator('#vaultSubmit').click();await page.locator('#appShell').waitFor({state:'visible'});};
 // Import an Android-style complete backup before creating demonstration records.
 const emptyBackup=await encryptData(emptyData(),phrase);await pc.locator('#restoreFile').setInputFiles({name:'MTCS-encrypted-complete-backup.zip',mimeType:'application/zip',buffer:androidBackupZip(emptyBackup)});
 await pc.getByRole('heading',{name:'Restore encrypted backup'}).waitFor();await pc.locator('#fld-secret').fill(phrase);await pc.getByRole('checkbox',{name:/authorize replacing/}).check();await pc.getByRole('button',{name:'Verify and restore'}).click();await pc.getByText(/Encrypted backup restored/).waitFor();
 await unlock(pc);await pc.locator('#nav [data-view="settings"]').click();await pc.getByRole('button',{name:'Add fictional example records'}).click();await pc.getByText('Fictional examples added').waitFor();
 await mobile.goto(remote+'/pc/login');await mobile.getByRole('heading',{name:'Sign in to your PC'}).waitFor();await mobile.locator('#password').fill(password);await mobile.getByRole('button',{name:'Sign in',exact:true}).click();await mobile.locator('#vaultScreen').waitFor({state:'visible'});await unlock(mobile);
 await mobile.locator('#bottomNav [data-view="cases"]').click();await mobile.getByRole('searchbox').fill('EXAMPLE-001');await mobile.getByRole('button',{name:'+ Attempt',exact:true}).click();await mobile.locator('#fld-outcome').selectOption('Unsuccessful Attempt');await mobile.locator('#fld-notePreset').selectOption('No Answer at Door - Left Card');await mobile.getByRole('button',{name:'Save attempt',exact:true}).click();await mobile.getByText(/Attempt saved/).waitFor();
 // PC refresh sees the phone's saved attempt.
 await pc.locator('#lockNow').click();await unlock(pc);await pc.locator('#nav [data-view="cases"]').click();await pc.getByRole('searchbox').fill('EXAMPLE-001');await pc.getByRole('button',{name:'EXAMPLE-001',exact:true}).click();await pc.getByText('No Answer at Door - Left Card',{exact:true}).waitFor();await pc.locator('#closeDialog').click();
 // Keep the PC's old snapshot, then save another phone edit.
 await mobile.getByRole('button',{name:'+ Attempt',exact:true}).click();await mobile.locator('#fld-outcome').selectOption('Posted');await mobile.locator('#fld-notePreset').selectOption('Posted / Third Attempt');await mobile.getByRole('button',{name:'Save attempt',exact:true}).click();await mobile.getByText(/Attempt saved/).waitFor();
 await mobile.getByRole('button',{name:'EXAMPLE-001',exact:true}).click();await mobile.getByRole('button',{name:'Generate affidavit',exact:true}).click();await mobile.locator('#fld-court').fill('Fictional PC Court');await mobile.locator('#fld-server').fill('Fictional Process Server');await mobile.getByRole('checkbox',{name:/I verified/}).check();await mobile.getByRole('button',{name:'Save affidavit draft'}).click();await mobile.getByRole('heading',{name:'Affidavit draft revisions'}).waitFor();assert((await mobile.locator('#printSheet').textContent()).includes('Affidavit of Service'));assert.equal((await mobile.pdf()).subarray(0,5).toString(),'%PDF-');await mobile.locator('#closeDialog').click();
 await pc.getByRole('button',{name:'+ Attempt',exact:true}).click();await pc.locator('#fld-outcome').selectOption('No answer');await pc.getByRole('button',{name:'Save attempt',exact:true}).click();await pc.getByText(/PC vault changed in another/).waitFor();await pc.locator('#closeDialog').click();
 const encrypted=await readFile(join(directory,'vault.json'),'utf8');const saved=await decryptData(encrypted,phrase);assert.equal(saved.cases.find(c=>c.caseNumber==='EXAMPLE-001').attempts.length,2);assert(!encrypted.includes('EXAMPLE-001'));
 // A disconnected phone cannot report a successful save.
 connected=false;await mobile.getByRole('button',{name:'+ Attempt',exact:true}).click();await mobile.locator('#fld-outcome').selectOption('No answer');await mobile.getByRole('button',{name:'Save attempt',exact:true}).click();await mobile.locator('#toast').waitFor({state:'visible'});assert(!(await mobile.locator('#toast').textContent()).includes('Attempt saved'));assert.equal(await readFile(join(directory,'vault.json'),'utf8'),encrypted);connected=true;await mobile.locator('#closeDialog').click();
 assert.equal(await mobile.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await mobile.locator('#toast').waitFor({state:'hidden'});
 if(process.env.MTCS_PC_SCREENSHOT)await mobile.screenshot({path:process.env.MTCS_PC_SCREENSHOT,fullPage:true});
 await mobile.getByRole('button',{name:'Sign out of PC',exact:true}).filter({visible:true}).click();await mobile.getByRole('heading',{name:'Sign in to your PC'}).waitFor();assert.equal(await mobile.evaluate(async()=> (await (await fetch('/api/pc/session')).json()).authenticated),false);
 assert.deepEqual(errors,[]);
 console.log('PASS: real PC HTTP listener, first-run setup, private HTTPS proxy login, Android ZIP restore, shared encrypted phone edits, affidavit/PDF, PC reload, conflict protection, offline save rejection, mobile layout and logout.');
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));await rm(directory,{recursive:true,force:true});}
