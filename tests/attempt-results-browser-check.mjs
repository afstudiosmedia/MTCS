import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {SUCCESSFUL_OUTCOMES,UNSUCCESSFUL_OUTCOMES} from '../web/model.mjs';
import {ATTEMPT_NOTE_PRESETS} from '../web/attempts.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.MTCS_PLAYWRIGHT||'playwright');
const origin='https://mtcs.test',web=join(import.meta.dirname,'../web');
const profile=await mkdtemp(join(tmpdir(),'mtcs-results-'));
const context=await chromium.launchPersistentContext(profile,{executablePath:process.env.MTCS_CHROME,serviceWorkers:'block'});
const types={html:'text/html',js:'text/javascript',mjs:'text/javascript',css:'text/css',png:'image/png',webmanifest:'application/manifest+json'};
try{
 await context.route(origin+'/**',async route=>{const path=new URL(route.request().url()).pathname;const name=path==='/'?'index.html':path.slice(1);if(!/^[\w.-]+$/.test(name))return route.abort();try{await route.fulfill({body:await readFile(join(web,name)),contentType:types[name.split('.').at(-1)]});}catch{await route.fulfill({status:404});}});
 const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.accept());page.setDefaultTimeout(8000);
 await page.goto(origin);const unlock=async create=>{await page.locator('#vaultPass').fill('Fictional test password');if(create)await page.locator('#vaultConfirm').fill('Fictional test password');await page.locator('#vaultSubmit').click();await page.locator('#appShell').waitFor({state:'visible'});};
 await unlock(true);await page.locator('#nav [data-view="settings"]').click();await page.getByRole('button',{name:'Add fictional example records'}).click();await page.getByText('Fictional examples added').waitFor();
 await page.setViewportSize({width:390,height:844});await page.locator('#bottomNav [data-view="cases"]').click();await page.getByRole('searchbox').fill('EXAMPLE-001');await page.getByRole('button',{name:'+ Attempt',exact:true}).click();
 const options=await page.locator('#fld-outcome option').allTextContents();for(const value of [...UNSUCCESSFUL_OUTCOMES,...SUCCESSFUL_OUTCOMES])assert(options.includes(value));
 assert.deepEqual(await page.locator('#fld-notePreset option').allTextContents(),['Custom notes / no preset',...ATTEMPT_NOTE_PRESETS]);
 await page.locator('#fld-outcome').selectOption('Unsuccessful Attempt');assert.equal(await page.locator('#fld-recipient').inputValue(),'');
 const custom='Fictional observation preserved on edit.';await page.locator('#fld-notes').fill(custom);await page.locator('#fld-notePreset').selectOption(ATTEMPT_NOTE_PRESETS[1]);assert.equal(await page.locator('#fld-notes').inputValue(),ATTEMPT_NOTE_PRESETS[1]+'\n'+custom);
 await page.getByRole('button',{name:'Save attempt',exact:true}).click();await page.getByText(/Attempt saved/).waitFor();
 await page.getByRole('button',{name:'EXAMPLE-001',exact:true}).click();await page.getByRole('button',{name:'Edit attempt',exact:true}).click();assert.equal(await page.locator('#fld-outcome').inputValue(),'Unsuccessful Attempt');assert.equal(await page.locator('#fld-notePreset').inputValue(),ATTEMPT_NOTE_PRESETS[1]);
 await page.locator('#fld-notePreset').selectOption(ATTEMPT_NOTE_PRESETS[2]);assert.equal(await page.locator('#fld-notes').inputValue(),ATTEMPT_NOTE_PRESETS[2]+'\n'+custom);await page.getByRole('button',{name:'Save attempt changes'}).click();await page.getByText(/Attempt updated/).waitFor();
 await page.reload();await unlock(false);await page.locator('#bottomNav [data-view="cases"]').click();await page.getByRole('searchbox').fill('EXAMPLE-001');await page.getByRole('button',{name:'EXAMPLE-001',exact:true}).click();await page.getByText(ATTEMPT_NOTE_PRESETS[2]+'\n'+custom,{exact:true}).waitFor();await page.locator('#closeDialog').click();
 await page.getByRole('button',{name:'+ Attempt',exact:true}).click();await page.locator('#fld-outcome').selectOption('Substitute Service - Abode');assert.equal(await page.locator('#fld-serviceMethod').inputValue(),'sub');assert.equal(await page.locator('#fld-recipient').inputValue(),'');assert(await page.locator('#fld-relationship').isVisible());assert(await page.locator('#fld-relationship').evaluate(e=>e.required));
 // Clearing the method cannot leave hidden substitute validation requirements.
 await page.locator('#fld-serviceMethod').selectOption('');assert.equal(await page.locator('#fld-outcome').inputValue(),'Served');assert.equal(await page.locator('#fld-relationship').isVisible(),false);
 await page.locator('#fld-outcome').selectOption('Posted');assert.equal(await page.locator('#fld-serviceMethod').inputValue(),'posting');await page.locator('#fld-notePreset').selectOption('Posted / Third Attempt');await page.getByRole('button',{name:'Save attempt',exact:true}).click();await page.getByText(/Attempt saved/).waitFor();
 await page.getByRole('button',{name:'EXAMPLE-001',exact:true}).click();await page.locator('.attempt-item strong').filter({hasText:/^Posted$/}).waitFor();assert(await page.locator('#dialogBody').getByText('Served',{exact:true}).isVisible());
 await page.getByRole('button',{name:'Generate affidavit',exact:true}).click();await page.locator('#fld-court').fill('Fictional Court');await page.locator('#fld-server').fill('Fictional Process Server');await page.getByRole('checkbox',{name:/I verified/}).check();await page.getByRole('button',{name:'Save affidavit draft'}).click();await page.getByRole('heading',{name:'Affidavit draft revisions'}).waitFor();const printed=await page.locator('#printSheet').textContent();assert(printed.includes('Affidavit of Service'));assert(printed.includes('Posted / Third Attempt'));assert(printed.includes('Unsuccessful Attempt'));assert.equal((await page.pdf()).subarray(0,5).toString(),'%PDF-');
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);
 console.log('PASS: 390px mobile results and notes dropdowns, custom notes, edit, encrypted reload, substitute controls, posted case status and service affidavit/PDF.');
}finally{await context.close();await rm(profile,{recursive:true,force:true});}
