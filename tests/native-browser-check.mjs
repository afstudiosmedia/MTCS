/** Explicitly simulated native bridge test. Does not authorize Google or execute ML Kit. */
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{chromium}=require('playwright');
const origin='https://appassets.androidplatform.net',web=join(import.meta.dirname,'../web'),profile=await mkdtemp(join(tmpdir(),'mtcs-native-ui-'));
const browser=await chromium.launchPersistentContext(profile,{executablePath:process.env.MTCS_CHROME,serviceWorkers:'block',headless:true});
try{
 await browser.route(origin+'/**',async route=>{
  const name=new URL(route.request().url()).pathname.split('/').pop();
  try{await route.fulfill({body:await readFile(join(web,name)),contentType:name.endsWith('html')?'text/html':name.endsWith('css')?'text/css':/\.(mjs|js)$/.test(name)?'text/javascript':'image/png'});}catch{await route.fulfill({status:404});}
 });
 await browser.addInitScript(()=>{
  window.nativeTest={requests:[],jobs:[],deleteFailures:1};
  window.addEventListener('load',()=>{
   const channel=new MessageChannel();channel.port1.onmessage=({data})=>{
    const request=JSON.parse(data);window.nativeTest.requests.push(request);const reply=(type,value)=>channel.port1.postMessage(JSON.stringify({type,value}));
    if(request.operation==='bio-status'){reply('bio-status','unavailable');return;}
    if(!request.operation.startsWith('intake-'))return;
    let result={};
    switch(request.operation){
     case'intake-connect':result={email:'fictional@example.invalid',authorized:true};break;
     case'intake-labels':result={labels:[{id:'INBOX',name:'Inbox'},{id:'Assignments',name:'Assignments'}]};break;
     case'intake-messages':result={messages:[{id:'fictional-email',subject:'Fictional assignments',from:'Fictional Sender',text:'Case: 26-FAKE-999',attachments:[{attachmentId:'fictional-attachment',filename:'fictional-50.pdf',mimeType:'application/pdf',size:1000}]}],cursor:''};break;
     case'intake-jobs':result={jobs:window.nativeTest.jobs};break;
     case'intake-job':result=window.nativeTest.jobs.find(job=>job.id===request.id);break;
     case'intake-delete-job':if(window.nativeTest.deleteFailures-->0){reply('intake-rpc',JSON.stringify({ticket:request.ticket,result:{},error:'Simulated document deletion failure'}));return;}window.nativeTest.jobs=window.nativeTest.jobs.filter(job=>job.id!==request.id);result={deleted:true};break;
     case'intake-pick':case'intake-download':{
      result={id:'job-fictional',documentId:'doc-fictional',filename:'fictional-50.pdf',sha256:'test-hash',pages:[],clientId:request.clientId||'',createdAt:1,state:'pending'};
      window.nativeTest.jobs=[result];break;
     }
     case'intake-process':{
      result=window.nativeTest.jobs[0];result.pages=[];
      for(let i=1;i<=50;i++)for(let side=1;side<=2;side++)result.pages.push({page:result.pages.length+1,text:`Case: 26-FAKE-${String(i).padStart(3,'0')}\nPage ${side} of 2\n${side===1?'Detainer warrant\nRespondent(s) (Name and Address)\nFictional Person '+i+'\n'+i+' Fictional Lane\nDemo Town, TN 11111\nCourt Date: 12/15/2026':'Return of service'}`,fingerprint:`page-${i}-${side}`,confidence:.98,uncertain:false});
      result.state='ready';result.total=100;break;
     }
     case'intake-save-job':Object.assign(window.nativeTest.jobs[0],{state:request.state});break;
    }
    reply('intake-rpc',JSON.stringify({ticket:request.ticket,result,error:''}));
   };
   window.postMessage('mtcs-backup-channel',origin,[channel.port2]);
  });
 });
 const page=await browser.newPage();page.setDefaultTimeout(12000);const errors=[];page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.accept());
 await page.goto(origin+'/assets/index.html');
 await page.locator('#vaultPass').fill('Fictional password 123');await page.locator('#vaultConfirm').fill('Fictional password 123');await page.locator('#vaultSubmit').click();await page.locator('#appShell').waitFor({state:'visible'});
 await page.locator('#nav [data-view="settings"]').click();await page.getByRole('button',{name:'Add fictional example records'}).click();await page.getByText('Fictional examples added').waitFor();
 await page.getByRole('button',{name:'Gmail Intake',exact:true}).click();await page.getByRole('button',{name:'Connect another Google account'}).click();
 await page.getByText('fictional@example.invalid · Gmail read-only authorization confirmed.').waitFor();
 const client=await page.locator('#native-client option').nth(1).getAttribute('value');await page.locator('#native-client').selectOption(client);await page.locator('#native-label').selectOption('Assignments');
 await page.getByRole('button',{name:'Check assignments now'}).click();await page.getByText('Fictional assignments',{exact:true}).waitFor();
 await page.locator('#native-label').selectOption('INBOX');assert.equal(await page.getByRole('button',{name:'Import fictional-50.pdf'}).count(),0);
 await page.locator('#native-label').selectOption('Assignments');await page.getByRole('button',{name:'Check assignments now'}).click();await page.getByText('Fictional assignments',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Import fictional-50.pdf'}).click();await page.getByRole('heading',{name:'Review scanned document'}).waitFor();
 assert.equal(await page.locator('#native-client').inputValue(),client);assert.equal(await page.locator('[name="1-caseNumber"]').inputValue(),'26-FAKE-001');
 assert.equal(await page.locator('[name="1-party"]').inputValue(),'Fictional Person 1');
 assert.equal(await page.locator('[name="1-address"]').inputValue(),'1 Fictional Lane, Demo Town, TN 11111');
 await page.locator('#native-review details.attempt-item').first().locator('summary').first().click();
 await page.locator('[name="1-party"]').fill('Verified fictional recipient');
 await page.locator('[name="1-address"]').fill('');
 await page.getByRole('button',{name:'Fill missing fields from OCR'}).click();
 assert.equal(await page.locator('[name="1-party"]').inputValue(),'Verified fictional recipient');
 assert.equal(await page.locator('[name="1-address"]').inputValue(),'1 Fictional Lane, Demo Town, TN 11111');
 await page.locator('[name="expected"]').fill('50');await page.getByRole('button',{name:'Recheck page matches'}).click();await page.getByText('Counts and page pairing reconciled.').waitFor();
 await page.locator('#native-verified').check();await page.getByRole('button',{name:'Approve validated batch'}).click();await page.getByText('50 reviewed cases saved.').waitFor();
 await page.locator('#closeDialog').click();await page.locator('#nav [data-view="cases"]').click();await page.getByRole('searchbox').fill('26-FAKE-');assert.equal(await page.locator('.case-row').count(),50);
 await page.getByRole('button',{name:'26-FAKE-001',exact:true}).click();await page.getByText('Verified fictional recipient',{exact:true}).waitFor();await page.getByRole('button',{name:'Original document / print packet 1'}).click();await page.getByRole('heading',{name:'Original document pages'}).waitFor();
 await page.getByRole('button',{name:'Print / save packet PDF'}).click();
 await page.waitForFunction(()=>window.nativeTest.requests.some(r=>r.operation==='intake-print'&&JSON.stringify(r.pages)==='[1,2]'));
 await page.getByRole('button',{name:'Delete document from MTCS',exact:true}).click();await page.getByRole('button',{name:'Retry document deletion',exact:true}).waitFor();
 assert.equal(await page.locator('.case-row').count(),50);await page.getByRole('button',{name:'Retry document deletion',exact:true}).click();await page.waitForFunction(()=>window.nativeTest.jobs.length===0);await page.getByText('Document deleted from MTCS.',{exact:true}).waitFor();await page.getByText('No imported documents.',{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>window.nativeTest.jobs.length),0);await page.locator('#closeDialog').click();await page.getByRole('button',{name:'26-FAKE-001',exact:true}).click();assert.equal(await page.getByRole('button',{name:/Original document \/ print packet/}).count(),0);
 await page.locator('#closeDialog').click();await page.locator('#nav [data-view="settings"]').click();await page.getByRole('button',{name:'Configure work reminders'}).click();await page.locator('[name="enabled"]').check();await page.getByRole('button',{name:'Save reminders'}).click();await page.getByText('Work reminders saved.').waitFor();
 for(const size of [{width:360,height:800},{width:800,height:360}]){await page.setViewportSize(size);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));}
 await page.locator('#lockNow').click();await page.locator('#vaultScreen').waitFor({state:'visible'});assert.equal(await page.locator('#content').textContent(),'');assert.equal(errors.length,0,errors.join('\n'));
 console.log('PASS (SIMULATED bridge): Google-account/label UI, selected attachment, 100-page review, 50 approved cases, original-page packet link, reminder settings, portrait/landscape width, vault lock. No real Gmail authorization or OCR executed.');
}finally{await browser.close();await rm(profile,{recursive:true,force:true});}
