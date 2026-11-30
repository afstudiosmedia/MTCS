import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.MTCS_PLAYWRIGHT || 'playwright');
const origin='https://mtcs.test';
const phrase='Fictional vault password';
const profile=await mkdtemp(join(tmpdir(),'mtcs-browser-'));
const web=join(import.meta.dirname,'../web');
const mime={'html':'text/html','js':'text/javascript','mjs':'text/javascript','css':'text/css','webmanifest':'application/manifest+json','png':'image/png'};
let context;

async function browser() {
  context=await chromium.launchPersistentContext(profile,{
    executablePath:process.env.MTCS_CHROME,serviceWorkers:'block',acceptDownloads:true,timeout:12_000,
  });
  await context.route(origin+'/**',async route=>{
    const pathname=new URL(route.request().url()).pathname;
    const name=pathname==='/'?'index.html':pathname.slice(1);
    if(!/^[\w.-]+$/.test(name)) return route.abort();
    try { await route.fulfill({body:await readFile(join(web,name)),contentType:mime[name.split('.').at(-1)]}); }
    catch { await route.fulfill({status:404}); }
  });
  const page=await context.newPage();
  page.setDefaultTimeout(8_000);
  page.on('dialog',dialog=>dialog.accept());
  await page.goto(origin);
  return page;
}

async function enterVault(page,create=false){
  await page.locator('#vaultPass').fill(phrase);
  if(create) await page.locator('#vaultConfirm').fill(phrase);
  await page.locator('#vaultSubmit').click();
  await page.locator('#appShell').waitFor({state:'visible'});
}

try {
  const page=await browser();
  await enterVault(page,true);
  await page.locator('#nav [data-view="settings"]').click();
  await page.getByRole('button',{name:'Add fictional example records'}).click();
  await page.getByText('Fictional examples added').waitFor();
  await page.locator('#nav [data-view="cases"]').click();
  await page.getByRole('searchbox').fill('EXAMPLE-001');
  assert.equal(await page.locator('.case-row').count(),1);
  await context.setOffline(true);
  await page.getByRole('button',{name:'+ Attempt',exact:true}).click();
  const address=await page.locator('#fld-attemptAddress').inputValue();assert(address);
  await page.locator('#fld-attemptAddress').fill(address.slice(0,6));await page.locator('.address-suggestions [role="option"]').first().click();assert.equal(await page.locator('#fld-attemptAddress').inputValue(),address);
  await page.locator('#fld-outcome').selectOption('No answer');
  await page.locator('#fld-notes').fill('Fictional offline attempt only');
  await page.locator('#fld-method').fill('No response at the recorded address');
  await page.getByRole('button',{name:'Save attempt'}).click();
  await page.getByText(/Attempt saved/).waitFor();
  await context.setOffline(false);
  await context.close();
  context=null;

  const reopened=await browser();
  await enterVault(reopened);
  await reopened.locator('#nav [data-view="cases"]').click();
  await reopened.getByRole('button',{name:'EXAMPLE-001',exact:true}).click();
  await reopened.getByText('Fictional offline attempt only').waitFor();
  await reopened.getByText('Local only',{exact:true}).waitFor();
  await reopened.getByRole('button',{name:'Mark entered',exact:true}).click();
  await reopened.getByText('Entered; unconfirmed',{exact:true}).waitFor();
  await reopened.getByRole('button',{name:'Confirm reported',exact:true}).click();
  await reopened.getByText('Confirmed',{exact:true}).waitFor();
  await reopened.locator('#closeDialog').click();
  await reopened.locator('#nav [data-view="settings"]').click();
  const downloaded=reopened.waitForEvent('download');
  await reopened.getByRole('button',{name:'Export encrypted backup'}).click();
  const archive=await readFile(await (await downloaded).path());
  assert.equal(JSON.parse(archive).format,'mtcs-vault-v1');
  assert.equal(archive.includes('Fictional offline attempt only'),false);
  await reopened.locator('#lockNow').click();
  assert.equal(await reopened.locator('#content').textContent(),'');
  await reopened.locator('#restoreFile').setInputFiles({
    name:'fictional-encrypted-backup.json',mimeType:'application/json',buffer:archive,
  });
  await reopened.locator('#fld-secret').fill(phrase);
  await reopened.getByRole('checkbox',{name:/authorize replacing/}).check();
  await reopened.getByRole('button',{name:'Verify and restore'}).click();
  await reopened.getByText(/Encrypted backup restored/).waitFor();
  await enterVault(reopened);
  await reopened.locator('#nav [data-view="cases"]').click();
  await reopened.getByRole('button',{name:'EXAMPLE-001',exact:true}).click();
  await reopened.getByText('Confirmed',{exact:true}).waitFor();
  await reopened.getByRole('button',{name:'Prepare return draft'}).click();
  await reopened.locator('#fld-court').fill('Fictional court');
  await reopened.locator('#fld-method').fill('No answer at the fictional address');
  await reopened.locator('#fld-server').fill('Fictional process server');
  await reopened.getByRole('checkbox',{name:/I verified/}).check();
  await reopened.getByRole('button',{name:'Save draft revision'}).click();
  await reopened.getByRole('heading',{name:'Return draft revisions'}).waitFor();
  assert.equal((await reopened.pdf()).subarray(0,5).toString(),'%PDF-');
  await reopened.locator('#closeDialog').click();
  await reopened.locator('#nav [data-view="settings"]').click();
  await reopened.getByRole('button',{name:'Process server details'}).click();
  await reopened.locator('#fld-name').fill('Fictional process server');
  await reopened.locator('#fld-address').fill('Fictional process server address');
  await reopened.getByRole('button',{name:'Save details'}).click();
  await reopened.getByText('Process server details saved.').waitFor();

  await reopened.setViewportSize({width:360,height:568});
  const more=reopened.locator('#bottomNav [data-view="settings"]');
  assert((await more.boundingBox()).y+(await more.boundingBox()).height<=568);
  await reopened.locator('#bottomNav [data-view="cases"]').click();
  await reopened.getByRole('button',{name:'EXAMPLE-001',exact:true}).click();
  await reopened.getByRole('button',{name:'Generate affidavit'}).click();
  assert.equal(await reopened.locator('#fld-server').inputValue(),'Fictional process server');
  assert.equal(await reopened.locator('#fld-method').inputValue(),'No response at the recorded address');
  assert.equal(await reopened.locator('#fld-documents').inputValue(),'Detainer');
  await reopened.locator('#fld-court').fill('Fictional court');
  await reopened.getByRole('checkbox',{name:/I verified/}).check();
  await reopened.getByRole('button',{name:'Save affidavit draft'}).click();
  await reopened.getByRole('heading',{name:'Affidavit draft revisions'}).waitFor();
  const printText=await reopened.locator('#printSheet').textContent();
  assert(printText.includes('Affidavit of Attempted Service'));
  assert(printText.includes('Fictional offline attempt only'));
  assert(printText.includes('Notary Public'));
  assert(printText.includes('Defendant / Respondent:'));
  const pdf=await reopened.pdf();
  assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
  if(process.env.MTCS_PREVIEW_PDF) await writeFile(process.env.MTCS_PREVIEW_PDF,pdf);
  await reopened.evaluate(()=>{window.print=()=>{window.mtcsTestPrinted=true;};});
  await reopened.getByRole('button',{name:'Print or save PDF'}).click();
  assert(await reopened.evaluate(()=>window.mtcsTestPrinted));
  await reopened.locator('#closeDialog').click();
  await reopened.getByRole('button',{name:'Scan case',exact:true}).click();
  await reopened.locator('#fld-sourceText').fill('Case: 26-FICT-015\nCourt: Example Sessions Court\nState: Tennessee\nCounty: Sample\nPlaintiff: Example Company\nRespondent: Example Person\nService Address: 100 Fictional Way\nCourt Date: 1/12/2027');
  await reopened.getByRole('button',{name:'Find case fields'}).click();
  await reopened.getByRole('heading',{name:'Review scanned case'}).waitFor();
  assert.equal(await reopened.locator('#fld-caseNumber').inputValue(),'26-FICT-015');
  assert.equal(await reopened.locator('#fld-court').inputValue(),'Example Sessions Court');
  assert.equal(await reopened.locator('#fld-state').inputValue(),'Tennessee');
  assert.equal(await reopened.locator('#fld-party').inputValue(),'Example Person');
  assert.equal(await reopened.locator('#fld-address').inputValue(),'100 Fictional Way');
  assert.equal(await reopened.locator('#fld-courtDate').inputValue(),'2027-01-12');
  assert.equal(await reopened.locator('#fld-clientId').inputValue(),'');
  console.log('PASS: offline persistence, backup restore, mobile-width controls, manual return, generated affidavit and PDF printing.');
} finally {
  await context?.close();
  await rm(profile,{recursive:true,force:true});
}
