import {readPortalBatch,importPortalBatch} from './portal-batch.mjs';
import {portalUrl,portalSuggestions,savePortalAssignment,findPortalCase,MAX_PORTAL_TEXT} from './portal-import.mjs';
export function createPortalUI(host){
 const {getData,change,send,isAndroid,modal,closeModal,toast,esc,field,area,select,uuid,clientLabel}=host;
 let pending=null,review=null,sequence=0,batch=null,batchClient=null,epoch=0;
 const loginUrl=client=>client.url||(client.system==='ServeManager'?'https://www.servemanager.com/login':'');
 function lock(){epoch++;batch=null;batchClient=null;pending=null;review=null;send({operation:'portal-cancel'});}
 function home(clientId){
  const client=getData()?.clients.find(item=>item.id===clientId);if(!client)return;
  epoch++;review=null;batch=null;batchClient=null;
  const url=loginUrl(client);
  modal('Import from '+clientLabel(client),`<p>Open one assigned job using this company’s login. Import its details, review the fields, then save.</p><p class="hint">${isAndroid?'Sign-in opens in a separate temporary browser. Sign in for each import; closing it clears its session.':'Open your company portal in your browser, then paste the text of one job here.'}</p><div class="inline-actions">${isAndroid&&url?`<button type="button" class="button primary" data-action="portal-open" data-id="${esc(client.id)}">Sign in and open a job</button>`:''}${url?`<a class="button" href="${esc(url)}" rel="noopener noreferrer" target="_blank">Open company portal</a>`:'<p>Add the company portal URL under Edit client to use sign-in importing.</p>'}</div><div class="inline-actions"><button type="button" class="button primary" data-action="portal-batch-file" data-id="${esc(client.id)}">Import encrypted job batch</button></div><form data-form="portal-paste" data-id="${esc(client.id)}">${area('Or paste one assignment’s job details','sourceText','','Copy the job details from the company portal. Do not paste passwords.')}${field('Job page URL (optional)','sourceUrl','','url')}<div class="form-actions"><button class="button primary" type="submit">Review job details</button></div></form><p class="hint">Imports do not report attempts or change anything in the company portal. Attached PDFs can be shared into Document Scanner separately.</p>`);
 }
 function open(clientId){
  const client=getData()?.clients.find(item=>item.id===clientId);if(!client)return;
  let url;try{url=portalUrl(loginUrl(client));}catch(error){toast(error.message);return;}
  const ticket=++sequence;pending={clientId,ticket};
  if(!send({operation:'portal-open',ticket,clientId,label:clientLabel(client),url})){pending=null;toast('Android connection is starting. Try again.');}
 }
 function stage(clientId,raw,sourceUrl=''){
  const client=getData()?.clients.find(item=>item.id===clientId);if(!client)return;
  const parsed=portalSuggestions(raw);sourceUrl=sourceUrl?portalUrl(sourceUrl):'';
  review={clientId,sourceUrl,jobId:parsed.jobId,fields:parsed.fields,raw};showReview(parsed.conflicts);
 }
 function showReview(conflicts=[]){
  const client=getData()?.clients.find(item=>item.id===review?.clientId);if(!client)return;
  const existing=review.jobId?findPortalCase(getData(),client.id,review.jobId):null;
  review.caseId=existing?.id||'';
  // Retain locally reviewed facts on repeat imports. New portal suggestions stay visible in the source excerpt only.
  const values=existing?{...review.fields,...existing}:review.fields;
  const linkable=getData().cases.filter(item=>item.clientId===client.id&&!item.portalSource);
  modal('Review imported assignment',`<p><strong>Company account: ${esc(clientLabel(client))}</strong> · ${esc(client.system)}</p>${existing?'<p class="notice">This job is already imported. Its saved fields are shown below. Saving preserves attempts, documents and reporting history.</p>':''}${conflicts.length?`<p class="notice warning">Review conflicting fields: ${esc(conflicts.join(', '))}. Conflicting suggestions were left blank.</p>`:''}<details><summary>Captured job text</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:240px;overflow:auto">${esc(review.raw||'')}</pre></details><form data-form="portal-save"><div class="form-grid">${field('Original company job number','jobId',review.jobId,'text','required maxlength="80"')}${field('Case number','caseNumber',values.caseNumber,'text','required maxlength="160"')}${field('Person to serve','party',values.party,'text','required maxlength="200"')}${field('Service address','address',values.address)}${field('Plaintiff','plaintiff',values.plaintiff)}${field('Court','court',values.court)}${field('County','county',values.county)}${field('State','state',values.state)}${field('Documents','documentType',values.documentType)}${field('Service deadline','deadline',values.deadline,'date')}${field('Court date','courtDate',values.courtDate,'date')}${field('Assigned on','assignedOn',values.assignedOn,'date')}${select('Assignment type','type',[['Civil','Civil'],['Detainer','Detainer'],['DCS','DCS'],['Other','Other']],values.type||'Civil')}${!existing?select('Link an existing assignment (optional)','caseId',[['','Create a new assignment'],...linkable.map(item=>[item.id,item.caseNumber+' · '+item.party])]):''}</div>${area('Instructions / notes','notes',values.notes||'')}<label><input type="checkbox" name="confirmedCompany" required> I checked that this job belongs to ${esc(clientLabel(client))}.</label><p class="hint">Only the reviewed fields and original job reference are saved. Attach original documents separately.</p><div class="form-actions"><button class="button" type="button" data-action="close-modal">Cancel</button><button class="button primary" type="submit">Save reviewed assignment</button></div></form>`);
 }
 function batchFile(clientId){
  epoch++;batch=null;batchClient=null;
  const client=getData()?.clients.find(item=>item.id===clientId);if(!client)return;
  modal('Open encrypted job batch',`<p>Selected company: <strong>${esc(clientLabel(client))}</strong></p><form data-form="portal-batch-file" data-id="${esc(clientId)}"><label>Encrypted job file<input type="file" name="batchFile" accept=".json,application/json" required></label>${field('Transfer passphrase','transferPassphrase','','password','required autocomplete="off"')}<p class="hint">Use the file created by the MTCS ServeManager browser scanner. Decryption happens on this device. This does not restore or replace your vault.</p><div class="form-actions"><button class="button primary" type="submit">Unlock and review jobs</button></div></form>`);
 }
 function batchReview(){
  const client=getData()?.clients.find(item=>item.id===batchClient);if(!client||!batch)return;
  modal('Review scanned jobs',`<p>Destination: <strong>${esc(clientLabel(client))}</strong></p><p>Scanner label: ${esc(batch.companyLabel)} · ${batch.jobs.length} jobs. Verify that this is the same company account. Existing source jobs are kept.</p><form data-form="portal-batch-save">${batch.jobs.map((job,index)=>{const existing=findPortalCase(getData(),client.id,job.jobId);return `<details class="attempt-item" ${batch.jobs.length<=6?'open':''}><summary>Job ${esc(job.jobId)} · ${esc(job.fields.party)} ${existing?'· Already imported':''}</summary>${existing?'<p>Existing assignment and history will be kept.</p>':`<label><input type="checkbox" name="include-${index}" checked> Import this job</label><div class="form-grid">${field('Court case number (if supplied)',index+'-caseNumber',job.fields.caseNumber)}${field('Person to serve',index+'-party',job.fields.party)}${field('Primary service address',index+'-address',job.fields.address)}${field('Plaintiff',index+'-plaintiff',job.fields.plaintiff)}${field('Court',index+'-court',job.fields.court)}${field('County',index+'-county',job.fields.county)}${field('Documents',index+'-documentType',job.fields.documentType)}${field('Deadline',index+'-deadline',job.fields.deadline,'date')}${field('Court date',index+'-courtDate',job.fields.courtDate,'date')}${select('Assignment type',index+'-type',[['Civil','Civil'],['DCS','DCS'],['Detainer','Detainer'],['Other','Other']],job.fields.type||'Civil')}</div>${area('Instructions',index+'-notes',job.fields.notes||'')}${!job.fields.caseNumber?'<p class="notice">No court case number was supplied. The original job number identifies this assignment; the court field stays blank.</p>':''}`}</details>`;}).join('')}<label><input type="checkbox" name="confirmedCompany" required> I reviewed these jobs and checked the correct company account.</label><div class="form-actions"><button class="button primary" type="submit">Import reviewed jobs</button></div></form>`);
 }
 async function submit(type,f,id){
  try{
   if(type==='portal-batch-file'){
    const ticket=epoch,file=f.batchFile;if(!file||file.size>10*1024*1024||typeof file.text!=='function')throw new Error('Choose an encrypted job file smaller than 10 MB.');
    const opened=await readPortalBatch(await file.text(),f.transferPassphrase);if(ticket!==epoch||!getData())return;
    batch=opened;batchClient=id;batchReview();return;
   }
   if(type==='portal-batch-save'&&batch){
    const rows=batch.jobs.filter((job,index)=>findPortalCase(getData(),batchClient,job.jobId)||f['include-'+index]==='on').map(job=>({...job,fields:{...job.fields}}));
    for(const row of rows){const index=batch.jobs.findIndex(job=>job.jobId===row.jobId);for(const key of ['caseNumber','party','address','plaintiff','court','county','documentType','deadline','courtDate','type','notes'])if(f[index+'-'+key]!==undefined)row.fields[key]=f[index+'-'+key];}
    let result;if(await change(data=>{result=importPortalBatch(data,batchClient,rows,{confirmedCompany:f.confirmedCompany==='on',id:uuid});})){batch=null;batchClient=null;closeModal();toast(`${result.added} jobs imported · ${result.skipped} existing jobs kept`);}return;
   }
   if(type==='portal-paste'){stage(id,String(f.sourceText||''),f.sourceUrl||'');return;}
   if(type==='portal-save'&&review){
    const snapshot=review,args={...snapshot,jobId:f.jobId,caseId:snapshot.caseId||f.caseId||'',fields:f,confirmedCompany:f.confirmedCompany==='on',id:uuid()};
    // Resolve a manually supplied job number too; require a fresh review of an existing job instead of silently updating it.
    const match=findPortalCase(getData(),snapshot.clientId,String(f.jobId||'').trim());
    if(match&&match.id!==args.caseId){review={...snapshot,jobId:f.jobId};showReview();return;}
    if(await change(data=>savePortalAssignment(data,args))){review=null;closeModal();toast('Assignment imported · company portal unchanged');}
   }
  }catch(error){toast(error.message);}
 }
 function receive(type,value){
  if(type!=='portal-result'&&type!=='portal-error'&&type!=='portal-cancelled')return false;
  let result;try{result=JSON.parse(value);}catch{return true;}
  if(!pending||result.ticket!==pending.ticket||result.clientId!==pending.clientId||!getData())return true;
  const clientId=pending.clientId;pending=null;
  if(type==='portal-error'){toast(result.error||'Portal import could not be opened. Use paste or Document Scanner.');return true;}
  if(type==='portal-cancelled')return true;
  try{if(String(result.text||'').length>MAX_PORTAL_TEXT)throw new Error('Open one assignment before importing.');stage(clientId,result.text,result.url);}catch(error){toast(error.message);}return true;
 }
 return {home,open,batchFile,submit,receive,lock};
}
