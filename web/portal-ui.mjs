import {portalUrl,portalSuggestions,savePortalAssignment,findPortalCase,MAX_PORTAL_TEXT} from './portal-import.mjs';
export function createPortalUI(host){
 const {getData,change,send,isAndroid,modal,closeModal,toast,esc,field,area,select,uuid,clientLabel}=host;
 let pending=null,review=null,sequence=0;
 const loginUrl=client=>client.url||(client.system==='ServeManager'?'https://www.servemanager.com/login':'');
 function lock(){pending=null;review=null;send({operation:'portal-cancel'});}
 function home(clientId){
  const client=getData()?.clients.find(item=>item.id===clientId);if(!client)return;
  review=null;
  const url=loginUrl(client);
  modal('Import from '+clientLabel(client),`<p>Open one assigned job using this company’s login. Import its details, review the fields, then save.</p><p class="hint">${isAndroid?'Sign-in opens in a separate temporary browser. Sign in for each import; closing it clears its session.':'Open your company portal in your browser, then paste the text of one job here.'}</p><div class="inline-actions">${isAndroid&&url?`<button type="button" class="button primary" data-action="portal-open" data-id="${esc(client.id)}">Sign in and open a job</button>`:''}${url?`<a class="button" href="${esc(url)}" rel="noopener noreferrer" target="_blank">Open company portal</a>`:'<p>Add the company portal URL under Edit client to use sign-in importing.</p>'}</div><form data-form="portal-paste" data-id="${esc(client.id)}">${area('Or paste one assignment’s job details','sourceText','','Copy the job details from the company portal. Do not paste passwords.')}${field('Job page URL (optional)','sourceUrl','','url')}<div class="form-actions"><button class="button primary" type="submit">Review job details</button></div></form><p class="hint">Imports do not report attempts or change anything in the company portal. Attached PDFs can be shared into Document Scanner separately.</p>`);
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
 async function submit(type,f,id){
  try{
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
 return {home,open,submit,receive,lock};
}
