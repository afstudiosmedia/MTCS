import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright');
const origin='https://mtcs.test',web=join(import.meta.dirname,'../web');
const profile=await mkdtemp(join(tmpdir(),'mtcs-portal-'));
const context=await chromium.launchPersistentContext(profile,{executablePath:process.env.MTCS_CHROME||'/usr/bin/chromium',serviceWorkers:'block',args:['--no-sandbox']});
const types={html:'text/html',js:'text/javascript',mjs:'text/javascript',css:'text/css',png:'image/png',webmanifest:'application/manifest+json'};
try{
 await context.route(origin+'/**',async route=>{const path=new URL(route.request().url()).pathname;const name=path==='/'?'index.html':path.slice(1);if(!/^[\w.-]+$/.test(name))return route.abort();try{await route.fulfill({body:await readFile(join(web,name)),contentType:types[name.split('.').at(-1)]});}catch{await route.fulfill({status:404});}});
 const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));page.setDefaultTimeout(10000);
 await page.setViewportSize({width:390,height:844});await page.goto(origin);
 await page.locator('#vaultPass').fill('Fictional portal passphrase');await page.locator('#vaultConfirm').fill('Fictional portal passphrase');await page.locator('#vaultSubmit').click();await page.locator('#appShell').waitFor({state:'visible'});
 await page.locator('#bottomNav [data-view="clients"]').click();
 for(const [name,system] of [['Fictional SM A','ServeManager'],['Fictional SM B','ServeManager'],['Fictional PST A','PST'],['Fictional PST B','PST']]){
  await page.getByRole('button',{name:'+ Add client',exact:true}).click();await page.locator('#fld-name').fill(name);await page.locator('#fld-system').selectOption(system);await page.locator('#fld-account').fill(name+' login');await page.locator('#fld-url').fill('https://portal.example/login');await page.getByRole('button',{name:'Add client',exact:true}).click();await page.getByText('Client saved',{exact:true}).waitFor();await page.locator('#dialogOverlay').waitFor({state:'hidden'});
 }
 const raw='Job Number: JOB-77\nCase Number: EXAMPLE-003\nRecipient: Fictional Person\nService Address: 123 Example Street\nService Deadline: 12/20/2026';
 async function begin(index){await page.getByRole('button',{name:'Import assigned job',exact:true}).nth(index).click();await page.locator('#fld-sourceText').fill(raw);await page.getByRole('button',{name:'Review job details',exact:true}).click();await page.getByRole('heading',{name:'Review imported assignment'}).waitFor();}
 for(let i=0;i<4;i++){await begin(i);assert.equal(await page.locator('#fld-caseNumber').inputValue(),'EXAMPLE-003');assert.equal(await page.locator('#fld-jobId').inputValue(),'JOB-77');await page.locator('[name="confirmedCompany"]').check();await page.getByRole('button',{name:'Save reviewed assignment',exact:true}).click();await page.getByText('Assignment imported · company portal unchanged',{exact:true}).waitFor();await page.locator('#dialogOverlay').waitFor({state:'hidden'});}
 await begin(0);assert((await page.locator('#dialogBody').textContent()).includes('already imported'));await page.locator('[name="confirmedCompany"]').check();await page.getByRole('button',{name:'Save reviewed assignment',exact:true}).click();await page.locator('#dialogOverlay').waitFor({state:'hidden'});
 await page.locator('#bottomNav [data-view="cases"]').click();assert.equal(await page.locator('#caseList .case-row').count(),4);assert((await page.locator('#caseList').textContent()).includes('Fictional PST B'));
 await page.getByRole('button',{name:'EXAMPLE-003',exact:true}).first().click();assert((await page.locator('#dialogBody').textContent()).includes('JOB-77'));await page.locator('#closeDialog').click();
 await page.locator('#lockNow').click();await page.locator('#vaultScreen').waitFor({state:'visible'});await page.locator('#vaultPass').fill('Fictional portal passphrase');await page.locator('#vaultSubmit').click();await page.locator('#appShell').waitFor({state:'visible'});await page.locator('#bottomNav [data-view="cases"]').click();assert.equal(await page.locator('#caseList .case-row').count(),4);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);
 // Execute the actual capture script against a fictional remote page. Passwords, forms, hidden text and inputs never enter the capture.
 const portal=await context.newPage();await portal.setContent('<main><h1>Job Number: JOB-77</h1><div>Case Number: EXAMPLE-003</div><input value="PRIVATE INPUT"><textarea>PRIVATE TEXTAREA</textarea><div hidden>HIDDEN SECRET</div><div style="display:none">HIDDEN CSS</div><script>/* PRIVATE SCRIPT */</script><p>Recipient: Fictional Person</p></main>');
 const capture=await readFile(join(web,'portal-capture.js'),'utf8');const result=await portal.evaluate(capture);assert(result.text.includes('EXAMPLE-003'));assert(!/PRIVATE|HIDDEN/.test(result.text));
 await portal.setContent('<main><form><input type="password" value="SECRET PASSWORD"></form></main>');assert.match((await portal.evaluate(capture)).error,/Finish signing in/);
 await portal.setContent('<main><form><input autocomplete="one-time-code" value="FICTIONAL-CODE"></form></main>');assert.match((await portal.evaluate(capture)).error,/Finish signing in/);
 console.log('PASS: four company accounts, parsed review, repeat import idempotency, encrypted lock/reopen, source identity, 390px mobile layout and remote capture privacy.');
}finally{await context.close();await rm(profile,{recursive:true,force:true});}
