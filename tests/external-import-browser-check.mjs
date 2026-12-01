/** Simulated Android bridge: exercises lock gating and the actual import/review UI. */
import assert from 'node:assert/strict';
import {previewImage} from './field-preview.mjs';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const origin='https://appassets.androidplatform.net',web=join(import.meta.dirname,'../web'),profile=await mkdtemp(join(tmpdir(),'mtcs-share-ui-'));
const browser=await chromium.launchPersistentContext(profile,{executablePath:process.env.MTCS_CHROME,serviceWorkers:'block',headless:true,hasTouch:true});
try{
 await browser.route(origin+'/**',async route=>{
  const name=new URL(route.request().url()).pathname.split('/').pop();
  try{await route.fulfill({body:await readFile(join(web,name)),contentType:name.endsWith('html')?'text/html':name.endsWith('css')?'text/css':/\.(mjs|js)$/.test(name)?'text/javascript':'image/png'});}catch{await route.fulfill({status:404});}
 });
 await browser.addInitScript(({previewImage})=>{
  window.nativeTest={requests:[],incoming:['one'],jobs:[],unlocked:false};
  window.addEventListener('load',()=>{
   const channel=new MessageChannel(),state=window.nativeTest;
   const reply=(type,value)=>channel.port1.postMessage(JSON.stringify({type,value}));
   state.share=id=>{if(!state.incoming.includes(id))state.incoming.push(id);reply('intake-external-pending',JSON.stringify({count:state.incoming.length,error:''}));};
   channel.port1.onmessage=async({data})=>{
    const request=JSON.parse(data);state.requests.push(request);let result={};
    if(request.operation==='bio-status'){reply('bio-status','unavailable');return;}
    if(!request.operation.startsWith('intake-'))return;
    switch(request.operation){
     case'intake-lock':state.unlocked=false;return;
     case'intake-unlock':state.unlocked=true;break;
     case'intake-external-status':result={count:state.incoming.length,error:''};break;
     case'intake-external-clear':state.incoming=[];result={count:0,error:''};break;
     case'intake-external-import':{
      if(!state.unlocked)throw Error('An external document was imported while locked.');
      const jobs=state.incoming.splice(0).map(id=>{
       let job=state.jobs.find(job=>job.id==='job-'+id);
       if(!job){job={id:'job-'+id,documentId:'doc-'+id,filename:'fictional-'+id+'.pdf',sha256:'fictional-'+id,pages:[],createdAt:1,state:'pending'};state.jobs.push(job);}
       return job;
      });result={jobs,remaining:0,importError:''};break;
     }
     case'intake-process':case'intake-reprocess':{
      result=state.jobs.find(job=>job.id===request.id);
      result.pages=[{page:1,text:'Court: Example Sessions Court\nCounty: Fictional',fingerprint:'fictional-cover',confidence:.98,uncertain:false},{page:2,text:'Case: 26-SHARED-001\nSummons\nRespondent\nJordan Example',fingerprint:'fictional-name',confidence:.98,uncertain:false},{page:3,text:'Service Address: 123 Fictional Lane\nDemo Town, TN 11111'+(request.operation==='intake-reprocess'?'\nCourt Date: 12/31/2026':''),fingerprint:'fictional-address',confidence:.98,uncertain:false}];result.state='ready';result.total=3;break;
     }
     case'intake-address-suggest':{
      if(!state.unlocked)throw Error('Address query while locked.');
      if(request.query.startsWith('Slow'))await new Promise(resolve=>setTimeout(resolve,1000));
      result={status:'available',suggestions:[request.query.startsWith('Slow')?'999 Stale Road, Demo Town, TN 11111':'789 Example Road, Demo Town, TN 11111']};break;
     }
     case'intake-preview':result={image:previewImage};break;
     case'intake-read-field':if(state.slowNextField){state.slowNextField=false;await new Promise(resolve=>setTimeout(resolve,650));}result={text:({county:'FICTIONAL',party:'Morgan Fictional',plaintiff:'Morgan Fictional',address:'123 Example Lane, Demo Town, TN 11111',caseNumber:'Court Case Number: 55-DR-2020-001234.02',assignedOn:'November 18, 2026',courtDate:'12/31/2026',deadline:'12/30/2026',documentType:'SUMMONS',receivedBy:'Fictional Agency',receivedFor:'MTCS',side:'Return of service'})[request.field]||request.field,image:previewImage};if(request.field==='address')result.alternatives=[{text:'123 Examp1e Lane, Demo Town, TN 11111',method:'Contrast'},{text:'123 Example Lane, Demo Town, TN 11111',method:'Adaptive threshold'}];break;
     case'intake-jobs':result={jobs:state.jobs};break;
     case'intake-job':result=state.jobs.find(job=>job.id===request.id);break;
     case'intake-save-job':result=state.jobs.find(job=>job.id===request.id);Object.assign(result,{state:request.state,reviewRows:request.reviewRows,reviewConfig:request.reviewConfig});break;
    }
    reply('intake-rpc',JSON.stringify({ticket:request.ticket,result,error:''}));
   };
   window.postMessage('mtcs-backup-channel',origin,[channel.port2]);
  });
 },{previewImage});
 const page=await browser.newPage();page.setDefaultTimeout(12000);const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',dialog=>dialog.accept());
 await page.goto(origin+'/assets/index.html');await page.locator('#externalUnlockNotice').waitFor({state:'visible'});
 assert.equal(await page.evaluate(()=>window.nativeTest.requests.some(r=>r.operation==='intake-external-import'||r.operation==='intake-unlock')),false);
 assert(!await page.locator('#vaultScreen').textContent().then(t=>t.includes('fictional-one.pdf')));
 await page.locator('#vaultPass').fill('Fictional password 123');await page.locator('#vaultConfirm').fill('Fictional password 123');await page.locator('#vaultSubmit').click();await page.locator('#appShell').waitFor({state:'visible'});
 await page.locator('#externalImportNotice').waitFor({state:'visible'});
 await page.locator('#nav [data-view="settings"]').click();await page.getByRole('button',{name:'Add fictional example records'}).click();await page.getByText('Fictional examples added').waitFor();
 await page.locator('#nav [data-view="cases"]').click();const initial=await page.locator('.case-row').count();
 await page.getByRole('button',{name:'Import shared documents',exact:true}).click();await page.getByRole('heading',{name:'Review scanned document'}).waitFor();
 assert.equal(await page.locator('[name="1-party"]').inputValue(),'Jordan Example');assert.equal(await page.locator('[name="1-address"]').inputValue(),'123 Fictional Lane, Demo Town, TN 11111');
 assert.equal(await page.locator('#native-mode').inputValue(),'single');
 assert.equal(await page.locator('[name="1-caseNumber"]').inputValue(),'26-SHARED-001');
 await page.locator('[name="1-party"]').fill('');
 await page.locator('#native-page-2').evaluate(node=>{node.closest('details').open=true;});
 await page.locator('.native-recognized-text[data-page="2"]').evaluate(node=>{node.closest('details').open=true;});
 await page.locator('[name="2-use-field"]').selectOption('party');
 await page.locator('.native-recognized-text[data-page="2"]').evaluate(node=>{const text=node.firstChild,index=text.textContent.indexOf('Jordan Example'),range=document.createRange();range.setStart(text,index);range.setEnd(text,index+'Jordan Example'.length);const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);});
 await page.locator('[data-native-action="use-text"][data-id="2"]').click();
 assert.equal(await page.locator('[name="1-party"]').inputValue(),'Jordan Example');
 await page.locator('[name="1-party"]').fill('Corrected Fictional Name');
 await page.getByRole('button',{name:'Re-scan original at higher detail'}).click();
 await page.waitForFunction(()=>window.nativeTest.requests.some(request=>request.operation==='intake-reprocess'));
 await page.getByRole('heading',{name:'Review scanned document'}).waitFor();
 assert.equal(await page.locator('[name="1-party"]').inputValue(),'Corrected Fictional Name');
 assert.equal(await page.locator('[name="1-courtDate"]').inputValue(),'2026-12-31');
 assert.equal(await page.locator('.case-row').count(),initial,'A case must not be created before approval.');
 await page.locator('#native-client').selectOption({index:1});await page.locator('#native-verified').check();await page.getByRole('button',{name:'Save reviewed assignment'}).click();await page.getByText('1 reviewed case saved.').waitFor();
 await page.locator('#closeDialog').click();await page.getByRole('searchbox').fill('26-SHARED-001');assert.equal(await page.locator('.case-row').count(),1);
 // Warm delivery of the same attachment opens the existing review, with no new OCR or case.
 await page.evaluate(()=>window.nativeTest.share('one'));await page.getByRole('button',{name:'Import shared documents',exact:true}).click();await page.getByRole('heading',{name:'Review scanned document'}).waitFor();
 assert.equal(await page.evaluate(()=>window.nativeTest.jobs.length),1);assert.equal(await page.evaluate(()=>window.nativeTest.requests.filter(r=>r.operation==='intake-process').length),1);
 assert.equal(await page.evaluate(()=>window.nativeTest.requests.filter(r=>r.operation==='intake-reprocess').length),1);
 const update=await page.locator('#native-update option').filter({hasText:'26-SHARED-001'}).getAttribute('value');
 await page.locator('#native-update').selectOption(update);await page.locator('[name="1-address"]').fill('456 Corrected Road');
 await page.locator('#native-verified').check();await page.getByRole('button',{name:'Save reviewed assignment'}).click();await page.getByText('1 reviewed case updated.').waitFor();
 await page.locator('#closeDialog').click();assert.equal(await page.locator('.case-row').count(),1);
 // An incoming share must not replace a user's unsaved form.
 await page.locator('#newCaseTop').click();await page.locator('#fld-party').fill('Unsaved fictional correction');
 await page.evaluate(()=>window.nativeTest.share('two'));assert.equal(await page.locator('#fld-party').inputValue(),'Unsaved fictional correction');await page.locator('#closeDialog').click();
 await page.getByRole('button',{name:'Dismiss shared items'}).click();await page.locator('#externalImportNotice').waitFor({state:'hidden'});assert.equal(await page.evaluate(()=>window.nativeTest.jobs.length),1);
 // Multiple attachments are staged individually and remain pending for review.
 await page.evaluate(()=>{window.nativeTest.share('two');window.nativeTest.share('three');});await page.getByRole('button',{name:'Import shared documents',exact:true}).click();await page.getByRole('heading',{name:'Document Scanner'}).waitFor();
 assert.equal(await page.evaluate(()=>window.nativeTest.jobs.length),3);assert.equal(await page.evaluate(()=>window.nativeTest.requests.filter(r=>r.operation==='intake-process').length),1);
 // A summons recipient can differ from its caption defendant, with older supporting filings.
 await page.locator('#closeDialog').click();
 await page.evaluate(()=>{
  const primary='55-DR-2020-001234.02';
  window.nativeTest.jobs.push({id:'job-summons',documentId:'doc-summons',filename:'fictional-summons.pdf',sha256:'fictional-summons',state:'ready',reviewConfig:{mode:'batch',expected:1},reviewRows:[{page:1,party:'Stale automatic guess',editedFields:[]}],pages:[
   {page:1,text:'NOTICE TO FILER\n'+primary+'\nRespondent: Cover Counsel\nService Address: 999 Counsel Road\nDemo Town, TN 11111'},
   {page:2,lines:[{text:'SUMMONS',box:[400,20,600,40],source:'pdf-text'}],text:'SUMMONS\nState of Alabama\nCourt Case Number\n'+primary+'\nIN THE CIRCUIT COURT OF FICTIONAL COUNTY, ALABAMA\nMorgan Fictional VS Alex Example\nNOTICE TO:\nMorgan Fictional, 123 Example Lane, Demo Town, TN 11111\n(Name and Address of Defendant)\nCourt Date: 12/31/2026',ocrAlternatives:[{text:'SUMMONS\nCourt Date: 12/30/2026\nRespondent: M0rgan Fictional',method:'Contrast OCR'}]},
   {page:3,text:'Case No.: 55-DR-2020-001234.01\nSupporting petition'}]});window.nativeTest.share('summons');
 });
 await page.getByRole('button',{name:'Import shared documents',exact:true}).click();await page.getByRole('heading',{name:'Review scanned document'}).waitFor();
 assert.equal(await page.locator('#native-mode').inputValue(),'single');assert.equal(await page.locator('[name="1-party"]').inputValue(),'Morgan Fictional');
 assert.equal(await page.locator('[name="1-captionDefendant"]').inputValue(),'Alex Example');assert.equal(await page.locator('[name="1-caseNumber"]').inputValue(),'55-DR-2020-001234.02');
 assert((await page.locator('#native-pair-summary').textContent()).includes('55-DR-2020-001234.01'));assert((await page.locator('#native-pair-summary').textContent()).includes('page 2 · SUMMONS'));assert.equal(await page.locator('[name="1-address"]').inputValue(),'123 Example Lane, Demo Town, TN 11111');const recipientChoices=await page.locator('[name="1-party-choices"] option').allTextContents();assert(recipientChoices.findIndex(value=>value.includes('Morgan Fictional'))<recipientChoices.findIndex(value=>value.includes('Cover Counsel')));
 const eligible=await page.locator('[name="1-retry-field"] option').evaluateAll(options=>options.map(option=>option.value));for(const key of ['caseNumber','assignedOn','courtDate','deadline','documentType','receivedBy','receivedFor','side'])assert(eligible.includes(key));
 assert.equal(await page.locator('[name="1-servedUpon"]').count(),0);assert.equal(await page.locator('[name="1-captionPlaintiff"]').count(),0);
 const dateChoice=page.locator('[name="1-courtDate-choices"]');assert(await dateChoice.locator('option').evaluateAll(options=>options.some(option=>option.textContent.includes('2026-12-30'))));await dateChoice.selectOption('read:2026-12-30');assert.equal(await page.locator('[name="1-courtDate"]').inputValue(),'2026-12-30');await dateChoice.selectOption('read:2026-12-31');
 const fieldValues={county:'FICTIONAL',party:'Morgan Fictional',plaintiff:'Morgan Fictional',address:'123 Example Lane, Demo Town, TN 11111',caseNumber:'55-DR-2020-001234.02',assignedOn:'2026-11-18',courtDate:'2026-12-31',deadline:'2026-12-30',documentType:'SUMMONS',receivedBy:'Fictional Agency',receivedFor:'MTCS',side:'back'};
 const selections={county:[.1,.08,.45,.14],party:[.1,.25,.55,.3],plaintiff:[.1,.17,.5,.22],address:[.1,.32,.75,.4]};
 for(const [key,value]of Object.entries(fieldValues)){
  const before=await page.evaluate(()=>window.nativeTest.requests.filter(request=>request.operation==='intake-read-field').length);
  await page.locator('[name="1-retry-field"]').selectOption(key);await page.getByRole('button',{name:'Read field at higher detail',exact:true}).first().click();
  await page.waitForFunction(()=>document.querySelector('#field-read-1 .field-crop-stage img')?.naturalWidth>0);
  if(await page.locator('[name="1-crop-page"]').inputValue()!=='2'){await page.locator('[name="1-crop-page"]').selectOption('2');await page.waitForFunction(()=>document.querySelector('#field-read-1 .field-crop-stage img')?.naturalWidth>0);}assert.equal(await page.locator('[name="1-crop-page"]').inputValue(),'2');if(selections[key])assert.equal(await page.getByRole('button',{name:'Read selected area',exact:true}).isDisabled(),true);
  assert.equal(await page.evaluate(()=>window.nativeTest.requests.filter(request=>request.operation==='intake-read-field').length),before,'Opening an unknown field must not reread a shared header.');
  await page.getByRole('button',{name:'Select area on image',exact:true}).click();
  const image=await page.locator('#field-read-1 .field-crop-stage img').boundingBox(),box=selections[key]||[.12,.45,.8,.52];
  await page.mouse.move(image.x+box[0]*image.width,image.y+box[1]*image.height);await page.mouse.down();await page.mouse.move(image.x+box[2]*image.width,image.y+box[3]*image.height,{steps:4});await page.mouse.up();
  await page.getByRole('button',{name:'Read selected area',exact:true}).click();await page.locator('[name="1-field-read-text"]').waitFor();assert.equal(await page.locator('[name="1-field-read-text"]').inputValue(),value);
  const request=await page.evaluate(()=>window.nativeTest.requests.filter(request=>request.operation==='intake-read-field').at(-1));assert.equal(request.field,key);assert.equal(request.page,2);assert(Math.abs(request.box[1]-box[1]*1000)<3);
  if(key==='address'){const options=page.locator('[name="1-crop-choices"] option'),variant=await options.evaluateAll(options=>options.find(option=>option.textContent.includes('Examp1e')).value);await page.locator('[name="1-crop-choices"]').selectOption(variant);assert((await page.locator('[name="1-field-read-text"]').inputValue()).includes('Examp1e'));const correct=await options.evaluateAll(options=>options.find(option=>option.textContent.includes('Example Lane')).value);await page.locator('[name="1-crop-choices"]').selectOption(correct);}
  await page.getByRole('button',{name:'Use corrected field text',exact:true}).click();assert.equal(await page.locator(`[name="1-${key}"]`).inputValue(),value);
 }
 const requests=await page.evaluate(()=>window.nativeTest.requests.filter(request=>request.operation==='intake-read-field'));assert.equal(new Set(requests.slice(0,4).map(request=>JSON.stringify(request.box))).size,4);
 // A late address response cannot replace a newly selected recipient response.
 await page.locator('[name="1-retry-field"]').selectOption('address');await page.getByRole('button',{name:'Read field at higher detail',exact:true}).first().click();await page.waitForFunction(()=>document.querySelector('#field-read-1 .field-crop-stage img')?.naturalWidth>0);
 await page.evaluate(()=>window.nativeTest.slowNextField=true);await page.getByRole('button',{name:'Read selected area',exact:true}).click();await page.waitForFunction(count=>window.nativeTest.requests.filter(request=>request.operation==='intake-read-field').length===count,requests.length+1);
 await page.locator('[name="1-retry-field"]').selectOption('party');await page.getByRole('button',{name:'Read field at higher detail',exact:true}).first().click();await page.waitForFunction(()=>document.querySelector('#field-read-1 .field-crop-stage img')?.naturalWidth>0);await page.getByRole('button',{name:'Read selected area',exact:true}).click();await page.locator('[name="1-field-read-text"]').waitFor();assert.equal(await page.locator('[name="1-field-read-text"]').inputValue(),'Morgan Fictional');
 await page.waitForTimeout(700);assert.equal(await page.locator('[name="1-field-read-text"]').inputValue(),'Morgan Fictional');

 await page.setViewportSize({width:390,height:844});await page.locator('[name="1-retry-field"]').selectOption('court');await page.getByRole('button',{name:'Read field at higher detail',exact:true}).first().click();await page.waitForFunction(()=>document.querySelector('#field-read-1 .field-crop-stage img')?.naturalWidth>0);await page.getByRole('button',{name:'Select area on image',exact:true}).click();
 const touchImage=await page.locator('#field-read-1 .field-crop-stage img').boundingBox(),cdp=await browser.newCDPSession(page);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:touchImage.x+touchImage.width*.15,y:touchImage.y+touchImage.height*.05}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:touchImage.x+touchImage.width*.9,y:touchImage.y+touchImage.height*.12}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 await page.getByRole('button',{name:'Read selected area',exact:true}).click();await page.locator('[name="1-field-read-text"]').waitFor();const touchRequest=await page.evaluate(()=>window.nativeTest.requests.filter(request=>request.operation==='intake-read-field').at(-1));assert.equal(touchRequest.field,'court');assert(Math.abs(touchRequest.box[0]-150)<3);assert(Math.abs(touchRequest.box[3]-120)<3);await cdp.detach();await page.setViewportSize({width:1280,height:720});
 await page.locator('#native-client').selectOption({index:1});await page.locator('#native-verified').check();await page.getByRole('button',{name:'Save reviewed assignment'}).click();await page.getByText('1 reviewed case saved.').waitFor();
 await page.locator('#closeDialog').click();await page.getByRole('searchbox').fill('55-DR-2020-001234.02');await page.locator('.case-title').click();
 assert((await page.locator('.detail-list').textContent()).includes('Morgan Fictional vs Alex Example'));
 await page.getByRole('button',{name:'Edit case',exact:true}).click();assert.equal(await page.locator('#fld-captionDefendant').inputValue(),'Alex Example');await page.locator('#closeDialog').click();
 await page.locator('.case-title').click();await page.getByRole('button',{name:'+ Record attempt',exact:true}).click();
 assert.equal(await page.locator('#fld-recipient').inputValue(),'Morgan Fictional');assert.equal(await page.locator('#fld-attemptAddress').inputValue(),'123 Example Lane, Demo Town, TN 11111');await page.locator('#fld-attemptAddress').fill('Slow Example');await page.waitForFunction(()=>window.nativeTest.requests.some(request=>request.operation==='intake-address-suggest'&&request.query==='Slow Example'));
 await page.locator('#fld-attemptAddress').fill('789 Example');await page.getByRole('option',{name:'789 Example Road, Demo Town, TN 11111 · Online address',exact:true}).waitFor();
 assert.equal(await page.getByRole('option',{name:/Stale Road/}).count(),0);await page.getByRole('option',{name:'789 Example Road, Demo Town, TN 11111 · Online address',exact:true}).click();
 assert.equal(await page.locator('#fld-attemptAddress').inputValue(),'789 Example Road, Demo Town, TN 11111');
 await page.locator('#fld-attemptAddress').fill('789 Example Road, Apt 4, Demo Town, TN 11111');await page.locator('#fld-recipient').focus();assert.equal(await page.locator('#fld-attemptAddress').inputValue(),'789 Example Road, Apt 4, Demo Town, TN 11111');
 await page.locator('#fld-serviceMethod').selectOption('personal');assert.equal(await page.locator('#fld-outcome').inputValue(),'Served');await page.getByRole('button',{name:'Save attempt',exact:true}).click();
 await page.locator('.case-title').click();await page.locator('[data-action="affidavit"]').click();await page.getByRole('heading',{name:'Review generated affidavit'}).waitFor();
 assert.equal(await page.locator('#fld-respondent').inputValue(),'Alex Example');assert.equal(await page.locator('#fld-servedUpon').inputValue(),'Morgan Fictional');assert.equal(await page.locator('#fld-plaintiff').inputValue(),'Morgan Fictional');
 assert.equal(await page.locator('#fld-method').inputValue(),'Personal service');assert.equal(await page.locator('#fld-recipient').inputValue(),'Morgan Fictional');
 await page.locator('#closeDialog').click();await page.locator('.case-title').click();await page.getByRole('button',{name:'+ Record attempt',exact:true}).click();
 assert.equal(await page.locator('#fld-attemptAddress').inputValue(),'123 Example Lane, Demo Town, TN 11111');await page.locator('#fld-serviceMethod').selectOption('sub');assert.equal(await page.locator('#fld-recipient').inputValue(),'');assert.equal(await page.locator('#fld-outcome').inputValue(),'Served');
 assert.equal(await page.locator('form[data-form="attempt"]').evaluate(form=>form.checkValidity()),false);
 await page.locator('#fld-recipient').fill('Taylor Fictional');await page.locator('#fld-relationship').fill('Spouse');await page.getByRole('button',{name:'Save attempt',exact:true}).click();await page.getByText(/Attempt saved/).waitFor();
 await page.locator('.case-title').click();await page.locator('[data-action="affidavit"]').click();await page.getByRole('heading',{name:'Review generated affidavit'}).waitFor();
 assert.equal(await page.locator('#fld-recipient').inputValue(),'Taylor Fictional');assert.match(await page.locator('#fld-method').inputValue(),/Sub service.*Spouse/);assert.equal(await page.locator('#fld-servedUpon').inputValue(),'Morgan Fictional');
 await page.locator('#fld-courtDate').fill('');await page.locator('#fld-receivedBy').fill('');await page.locator('#fld-receivedFor').fill('');await page.locator('#fld-server').fill('Fictional server');await page.getByRole('checkbox',{name:/I verified/}).check();await page.getByRole('button',{name:'Save affidavit draft',exact:true}).click();await page.getByRole('heading',{name:'Affidavit draft revisions'}).waitFor();
 const printed=await page.locator('#printSheet').textContent();assert(!printed.includes('DRAFT FOR REVIEW AND SIGNATURE'));assert(!(await page.locator('body').textContent()).includes('DRAFT FOR REVIEW AND SIGNATURE'));assert(!printed.includes('Received by:'));assert(!printed.includes('Court Date:'));assert(!printed.includes('For:'));assert(printed.includes('Recipient Name / Address:'));assert.equal(await page.locator('#printSheet .affidavit-row').count(),4);
 await page.locator('#closeDialog').click();await page.locator('.case-title').click();await page.getByRole('button',{name:'Edit attempt',exact:true}).first().click();await page.getByRole('heading',{name:'Edit service attempt'}).waitFor();await page.locator('#fld-method').fill('Corrected delivery detail');await page.getByRole('button',{name:'Save attempt changes',exact:true}).click();await page.getByText('Attempt updated · client portal needs updating',{exact:true}).waitFor();
 await page.locator('.case-title').click();await page.getByRole('button',{name:'Saved service documents',exact:true}).click();assert.equal(await page.getByRole('button',{name:'Print or save PDF',exact:true}).isDisabled(),true);await page.getByText(/This draft predates/).waitFor();await page.getByRole('button',{name:'Revise draft',exact:true}).click();assert.match(await page.locator('#fld-method').inputValue(),/Corrected delivery detail/);await page.locator('#closeDialog').click();await page.locator('.case-title').click();await page.getByRole('button',{name:'Saved service documents',exact:true}).click();
 await page.getByRole('button',{name:'Delete draft',exact:true}).click();await page.getByRole('heading',{name:'Case 55-DR-2020-001234.02'}).waitFor();await page.getByRole('button',{name:'Delete attempt',exact:true}).first().click();await page.waitForFunction(()=>document.querySelectorAll('[data-action="edit-attempt"]').length===1);assert.equal(await page.getByRole('button',{name:'Edit attempt',exact:true}).count(),1);
 await page.locator('#closeDialog').click();
 await page.evaluate(()=>window.nativeTest.share('summons'));await page.getByRole('button',{name:'Import shared documents',exact:true}).click();await page.getByRole('heading',{name:'Review scanned document'}).waitFor();await page.locator('[name="1-retry-field"]').selectOption('party');await page.getByRole('button',{name:'Read field at higher detail',exact:true}).first().click();await page.waitForFunction(()=>document.querySelector('#field-read-1 .field-crop-stage img')?.naturalWidth>0);assert.equal(await page.getByRole('button',{name:'Read selected area',exact:true}).isDisabled(),false);assert(Math.abs(Number(await page.locator('[name="1-crop-top"]').inputValue())-25)<.2);
 await page.locator('[name="1-crop-page"]').selectOption('1');await page.waitForFunction(()=>document.querySelector('#field-read-1 .field-crop-stage img')?.naturalWidth>0);assert.equal(await page.getByRole('button',{name:'Read selected area',exact:true}).isDisabled(),true);await page.locator('#closeDialog').click();
 await page.evaluate(()=>{window.nativeTest.jobs.push({id:'job-legacy',documentId:'doc-legacy',filename:'fictional-legacy.pdf',state:'ready',pages:[{page:1,text:'SUMMONS\nCourt Case Number: 55-DR-2020-005555.02',engine:'pdf-text'}]});window.nativeTest.share('legacy');});
 await page.getByRole('button',{name:'Import shared documents',exact:true}).click();await page.waitForFunction(()=>window.nativeTest.requests.some(request=>request.operation==='intake-reprocess'&&request.id==='job-legacy'));
 await page.getByRole('heading',{name:'Review scanned document'}).waitFor();assert.equal(await page.locator('[name="1-party"]').inputValue(),'Jordan Example');assert.equal(await page.locator('[name="1-address"]').inputValue(),'123 Fictional Lane, Demo Town, TN 11111');
 assert.equal(await page.evaluate(()=>window.nativeTest.requests.filter(request=>request.operation==='intake-reprocess'&&request.id==='job-legacy').length),1);
 await page.locator('#closeDialog').click();await page.locator('#lockNow').click();await page.locator('#vaultScreen').waitFor({state:'visible'});
 const imports=await page.evaluate(()=>window.nativeTest.requests.filter(r=>r.operation==='intake-external-import').length);
 await page.evaluate(()=>window.nativeTest.share('four'));await page.locator('#externalUnlockNotice').waitFor({state:'visible'});
 assert.equal(await page.evaluate(()=>window.nativeTest.requests.filter(r=>r.operation==='intake-external-import').length),imports);
 assert.equal(errors.length,0,errors.join('\n'));
 console.log('PASS (SIMULATED Android bridge): locked delivery, explicit import, populated review, approval-only case creation, duplicate reuse, warm delivery without discarding a form, dismiss, multiple documents, summons recipient/caption separation through saving and affidavit defaults, address autocomplete with stale-result rejection and manual edits, personal/sub service through affidavit generation, and lock gating.');
}finally{await browser.close();await rm(profile,{recursive:true,force:true});}
