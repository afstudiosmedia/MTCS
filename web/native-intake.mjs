import {fieldPagePriority,packetContext} from './packet-context.mjs';
import {FIELD_DEFINITIONS,normalizeReviewValue,unifiedPartyFields,DATE_FIELDS,sameParty} from './review-fields.mjs';
import {cropReadChoices} from './read-choices.mjs';
import {fieldRegion,selectionBox,validRegion} from './field-region.mjs';
import {queueDocumentDeletion} from './records.mjs';
import { recognizedRows, importReviewedJob, fillMissingRecognizedFields, inferredReviewMode, combineSingleRows, restoreReviewedRows, needsOcrRefresh, savedReviewRows } from './native-review.mjs';
import { reconcilePages } from './detainers.mjs';
import { extractCaseFields } from './intake.mjs';

export function createNativeIntake(host) {
  const {getData,change,send,modal,toast,esc,clientLabel,reviewText}=host;
  let sequence=0,epoch=0,ready=false,unlocking=null,currentJob=null,rows=[],messages=[],cursor='',mailbox='',labels=[],processing=false,messagesContext=null,ocrEdge=3200;
  const pending=new Map(),fieldReaders=new Map();
  let externalCount=0,externalError='',externalImporting=false;
  const button=(label,action,id='')=>`<button type="button" class="button" data-native-action="${action}" data-id="${esc(id)}">${esc(label)}</button>`;
  const input=(label,name,value='',type='text')=>`<div class="form-field"><label>${esc(label)}<input name="${esc(name)}" type="${type}" value="${esc(value)}"></label></div>`;
  const detail=()=>`<label>OCR detail <select id="native-detail">${[[1600,'Fast · clear scans'],[2400,'Standard'],[3200,'Detailed · small print']].map(([value,label])=>`<option value="${value}" ${value===ocrEdge?'selected':''}>${label}</option>`).join('')}</select></label>`;
  const clients=value=>`<label>Client / account <select id="native-client"><option value="">Choose the client…</option>${getData().clients.map(client=>`<option value="${esc(client.id)}" ${value===client.id?'selected':''}>${esc(clientLabel(client))}</option>`).join('')}</select></label>`;
  function rpc(operation,fields={}) {
    return new Promise((resolve,reject)=>{
      const ticket=++sequence;
      pending.set(ticket,{resolve,reject});if(send({operation:'intake-'+operation,ticket,...fields})===false){pending.delete(ticket);reject(new Error('Android integration is starting. Try again in a moment.'));}
    });
  }
  async function unlock(){
    if(ready)return;
    if(unlocking)return unlocking;
    const ticket=epoch;
    unlocking=(async()=>{
      let key=getData()?.nativeDocumentKey;
      if(!key){key=btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));if(!await change(data=>{data.nativeDocumentKey=key;}))throw new Error('Document encryption setup could not be saved.');}
      if(ticket!==epoch)throw new Error('Vault locked.');
      await rpc('unlock',{key});if(ticket===epoch)ready=true;
    })().finally(()=>{unlocking=null;});return unlocking;
  }
  function lock(){epoch++;ready=false;unlocking=null;currentJob=null;rows=[];messages=[];labels=[];mailbox='';cursor='';processing=false;messagesContext=null;
    externalImporting=false;
    for(const item of pending.values())item.reject(new Error('Vault locked.'));pending.clear();send({operation:'intake-lock'});
  }
  function receive(type,value){
    if(type==='intake-external-pending'){externalNotice(JSON.parse(value));return true;}
    if(type==='intake-rpc'){
      const response=JSON.parse(value),item=pending.get(response.ticket);if(item){pending.delete(response.ticket);response.error?item.reject(new Error(response.error)):item.resolve(response.result);}return true;
    }
    if(type==='intake-progress'){
      const progress=JSON.parse(value),target=document.getElementById('native-progress');
      if(target)target.textContent=`Recognized ${progress.done} of ${progress.total||'?'} pages. ${progress.state==='ready'?'Ready for review.':'Original is encrypted; completed pages are saved.'}`;
      return true;
    }return false;
  }
  function externalNotice(status){
    if(status){externalCount=Math.max(0,Number(status.count)||0);externalError=String(status.error||'');}
    const shown=externalCount>0||!!externalError;
    document.getElementById('externalUnlockNotice')?.classList.toggle('hidden',!shown);
    document.getElementById('externalImportNotice')?.classList.toggle('hidden',!shown);
    const message=document.getElementById('externalImportMessage');
    if(message)message.textContent=externalError||`${externalCount} shared document${externalCount===1?'':'s'} ready to import. Originals will be copied into your encrypted vault for review.`;
    const target=document.getElementById('externalImportButton');if(target)target.disabled=!externalCount||externalImporting||processing;
  }
  async function checkExternal(){const ticket=epoch,status=await rpc('external-status');if(ticket===epoch)externalNotice(status);}
  async function importExternal(){
    if(processing||externalImporting)throw new Error('Finish or pause the current scan before importing shared documents.');
    await unlock();const ticket=epoch;externalImporting=true;externalNotice();
    modal('Importing shared documents','<p>Copying into encrypted private storage. No cases are created until you review the recognized fields.</p>');
    try{
      const result=await rpc('external-import',{ocrEdge});if(ticket!==epoch)return;
      externalNotice({count:result.remaining,error:result.importError});
      const jobs=result.jobs||[];
      if(jobs.length===1&&!result.importError){const item=jobs[0];if(['ready','reviewed','partial'].includes(item.state))showReview(item);else await process(item);}
      else{await home();toast(result.importError||`${jobs.length} document${jobs.length===1?'':'s'} imported. Open each document to recognize and review it.`);}
    }catch(error){if(ticket===epoch){externalError=error.message;externalNotice();await home();toast(error.message);}}
    finally{if(ticket===epoch){externalImporting=false;externalNotice();}}
  }
  async function clearExternal(){if(externalImporting)throw new Error('Wait for the current import to finish.');externalNotice(await rpc('external-clear'));toast('Pending shared items dismissed. Imported documents were kept.');}
  function processingView(){modal('Recognizing document',`<p>${esc(currentJob?.filename||'Document')}</p><p id="native-progress" role="status">Recognition is running. Completed pages are saved.</p>${button('Pause processing','cancel')}<p>Return to other MTCS records while processing, or pause before starting another intake.</p>`);}
  async function home(){
    if(processing){processingView();return;}
    await unlock();const {jobs:allJobs}=await rpc('jobs');const pendingDeletes=getData().pendingDocumentDeletes||[],jobs=allJobs.filter(job=>!pendingDeletes.some(item=>item.jobId===job.id));
    await change(data=>{data.pendingNativeJobs=jobs.map(job=>({id:job.id,reviewed:job.state==='reviewed'}));});
    modal('Document Scanner',`<p>Offline PDF and image recognition. Review every value before creating a case.</p>${detail()}<div class="inline-actions">${button('Select PDF or image','pick')}${button('Scan with camera','camera')}${button('Gmail Intake','gmail')}</div>
      <p class="hint">Camera captures full-resolution JPEGs directly into encrypted storage. Good lighting and a steady frame improve recognition.</p><h3>Pending and reviewed documents</h3>`+pendingDeletes.map(item=>`<div class="notice warning">Deletion pending: ${esc(item.filename)} ${button('Retry document deletion','retry-delete',item.jobId)}</div>`).join('')+
      (jobs.length?jobs.sort((a,b)=>b.createdAt-a.createdAt).map(job=>`<div class="attempt-item"><strong>${esc(job.filename)}</strong><p>${esc(job.state)} · ${job.completed??job.pages?.length??0} / ${job.total||'?'} pages · ${esc(getData().clients.find(c=>c.id===job.clientId)?.name||'Client to be reviewed')}</p>${job.error?`<p class="notice warning">${esc(job.error)}</p>`:''}${button(['ready','reviewed','partial'].includes(job.state)?'Review document':'Resume / retry OCR','job',job.id)}${button('Delete document','delete-document',job.id)}</div>`).join(''):'<p>No imported documents.</p>'));
  }
  async function finishDocumentDeletion(document){
    const response=await rpc('delete-job',{id:document.jobId,documentId:document.documentId});
    if(await change(data=>{data.pendingDocumentDeletes=(data.pendingDocumentDeletes||[]).filter(item=>item.jobId!==document.jobId);})){await home();toast(response.originalRetained?'Import removed. Original retained for another import.':'Document deleted from MTCS.');}
  }
  async function deleteDocument(id){
    if(processing||externalImporting)throw new Error('Pause document processing before deleting a document.');
    const document=await rpc('job',{id}),count=getData().cases.filter(item=>item.documents?.some(entry=>entry.jobId===id)).length;
    if(!confirm(`Delete ${document.filename} from MTCS and remove its links from ${count} case(s)? Case records and attempts stay. The original in Gmail or Files is not deleted.`))return;
    const marker={jobId:id,documentId:document.documentId,filename:document.filename};
    if(await change(data=>queueDocumentDeletion(data,marker)))try{await finishDocumentDeletion(marker);}catch(error){await home();throw error;}
  }
  async function pick(camera=false){
    const result=await rpc(camera?'camera':'pick',{ocrEdge});await process(result);
  }
  async function process(job,rerun=false){
    if(processing)throw new Error('A document is already being processed. Pause it before starting another.');
    await change(data=>{if(!(data.pendingNativeJobs??=[]).some(item=>item.id===job.id))data.pendingNativeJobs.push({id:job.id,reviewed:false});});
    currentJob=job;processing=true;externalNotice();const ticket=epoch;
    modal('Recognizing document',`<p>${esc(job.filename)}</p><p id="native-progress" role="status">Preparing offline recognition…</p>${button('Pause processing','cancel')}<p>Completed pages remain encrypted if the app closes. Resume from Document Scanner.</p>`);
    try{job=await rpc(rerun?'reprocess':'process',{id:job.id,ocrEdge:rerun?3200:ocrEdge});if(ticket!==epoch)return;processing=false;externalNotice();showReview(job);}
    catch(error){if(ticket!==epoch)return;processing=false;externalNotice();toast(error.message);await home();}
  }
  async function job(id){const item=await rpc('job',{id});
    if(['ready','reviewed','partial'].includes(item.state))showReview(item);else await process(item);
  }
  const fieldNames=FIELD_DEFINITIONS,readableFields=[...fieldNames,['Page side','side']];
  let pageChoices=new Map(),reviewMode='single';
  function choicesFor(row,key){
    const active=reviewMode==='single'?rows.filter(item=>!item.ignored):row.caseNumber?rows.filter(item=>!item.ignored&&item.caseNumber?.toUpperCase()===row.caseNumber.toUpperCase()):[row],values=new Map();
    for(const item of active)for(const choice of pageChoices.get(item.page)?.[key]||[]){const id=choice.value.toLowerCase(),ranked={...choice,score:choice.score+fieldPagePriority(item,key)};const old=values.get(id);if(!old||ranked.score>old.score)values.set(id,ranked);}
    return [...values.values()].sort((a,b)=>b.score-a.score).slice(0,8);
  }
  function candidateOptions(choices){return '<option value="">Choose a suggested read…</option>'+choices.map(item=>`<option value="read:${esc(item.value)}" data-evidence="${esc(JSON.stringify(item.evidence||{page:item.page,method:'Selected read',text:item.value}))}">${esc(item.value)} · page ${item.page} · ${esc(item.methods.join(' / '))}${item.agreement>1?' · '+item.agreement+' reads agree':''}</option>`).join('')+'<option value="blank">Not provided / leave blank</option>';}
  function refreshChoices(key){const form=document.getElementById('native-review');if(!form)return;for(const row of rows)for(const [,field]of fieldNames){if(key&&field!==key)continue;const select=form.elements[`${row.page}-${field}-choices`];if(select){const chosen=select.value;select.innerHTML=candidateOptions(choicesFor(row,field));if([...select.options].some(option=>option.value===chosen))select.value=chosen;}}}
  const reviewConflicts=row=>(row.conflicts||[]).filter(key=>fieldNames.some(([,field])=>field===key));
  function reviewInput(row,label,key){
    const choices=choicesFor(row,key),value=key==='captionDefendant'&&sameParty(row[key],row.party)?'':row[key]||'';
    const select=`<select name="${row.page}-${key}-choices" aria-label="${esc(label)} suggested reads">${candidateOptions(choices)}</select>`;
    const control=`<div class="form-field"><label>${esc(label)}${select}<input name="${row.page}-${key}" aria-label="${esc(label)} value" type="${DATE_FIELDS.includes(key)?'date':'text'}" value="${esc(value)}" placeholder="Edit or enter a value"></label>${row.evidence?.[key]?.page&&row.evidence[key].page!==row.page?`<small>Suggested from page ${row.evidence[key].page}</small>`:''}</div>`;
    return key==='captionDefendant'?`<details class="form-field" ${value?'open':''}><summary>Different respondent in court caption (only if needed)</summary>${control}</details>`:control;
  }

  function showReview(job){
    fieldReaders.clear();currentJob=job;rows=restoreReviewedRows(recognizedRows(job),job.reviewRows||[]);
    if(needsOcrRefresh(rows)){void process(job,true);return;}
    const inferred=inferredReviewMode(rows),refreshSingle=inferred==='single'&&rows.some(row=>row.serviceInstrument&&!/detainer/i.test(row.serviceInstrument))&&Number(job.reviewConfig?.expected||0)<=1;
    const mode=refreshSingle||job.reviewConfig?.mode==='batch'&&!Number(job.reviewConfig.expected)?inferred:job.reviewConfig?.mode||inferred;
    if(mode==='single')rows=combineSingleRows(rows);
    reviewMode=mode;
    pageChoices=new Map(rows.map(row=>[row.page,row.fieldChoices||{}]));const paired=reconcilePages(rows,0).packets.length;
    const prior=getData().nativeImports?.find(item=>item.id===job.id),reviewClient=prior?.clientId||job.clientId;
    modal('Review scanned document',`<p>${esc(job.filename)} · ${job.pages.length} pages. ${paired} case pairs recognized.</p><p class="notice warning">OCR may be wrong. Blank values remain unknown. Verify the client, dates, numbers, page sides, and all exceptions against the original.</p>
      ${job.clientId&&!prior?`<p class="hint">Imported for ${esc(getData().clients.find(c=>c.id===job.clientId)?.name||'the selected client')}. To correct this pending association, choose the right client and explicitly approve below. Update the Gmail label association separately for future mail.</p><p><label><input id="native-reassign" type="checkbox"> I explicitly approve reassigning this unreviewed document to the selected client.</label></p>`:''}<form id="native-review"><div class="form-grid">${clients(reviewClient)}<label>Review mode<select id="native-mode"><option value="batch" ${mode==='batch'?'selected':''}>Detainer batch</option><option value="single" ${mode==='single'?'selected':''}>Single assignment / update</option></select></label>${input('Expected cases (enter from assignment)','expected','', 'number')}${input('Batch name','batchName',job.filename)}</div>
      <p class="hint">The person to serve and address come from the summons service block when available. The caption names are kept separately and may differ from the service recipient. Verify them against the original. For a single assignment, the first included page combines unambiguous fields from all included pages. Verify those fields before saving. For batches, each case needs exactly one front and one back with matching case numbers.</p>${button('Fill missing fields from OCR','fill-missing')}${button('Re-scan original at higher detail','reprocess')}<p class="hint">Use this on previously scanned documents to try the improved recognition. Manual corrections are kept; automatic suggestions are refreshed.</p>
      <div id="native-pair-summary"></div>${rows.map(row=>`<details class="attempt-item" ${mode==='single'&&row===rows.find(item=>!item.ignored)?'open':''}><summary>Page ${row.page} · ${esc(row.caseNumber||'Number unknown')} · ${esc(row.side||'Side unknown')}${row.uncertain?' · Recognition uncertain':''}${reviewConflicts(row).length?' · Conflicting fields':''}</summary><div class="inline-actions">${button('Display original page','preview',String(row.page))}</div>${reviewConflicts(row).length?`<p class="notice warning">Conflicting values were left blank: ${esc(reviewConflicts(row).join(', '))}</p>`:''}<div id="native-page-${row.page}"></div><label>Field to read again<select name="${row.page}-retry-field">${readableFields.map(([label,key])=>`<option value="${key}">${esc(label)}</option>`).join('')}</select></label>${button('Read field at higher detail','read-field',String(row.page))}<div id="field-read-${row.page}"></div><div class="form-grid">${fieldNames.filter(([,key])=>!['receivedBy','receivedFor'].includes(key)).map(([label,name])=>reviewInput(row,label,name)).join('')}<details class="form-field" ${row.receivedBy||row.receivedFor?'open':''}><summary>Additional affidavit details (optional)</summary>${fieldNames.filter(([,key])=>['receivedBy','receivedFor'].includes(key)).map(([label,name])=>reviewInput(row,label,name)).join('')}</details><label>Side<select name="${row.page}-side"><option value="">Unknown / cover sheet</option><option value="front" ${row.side==='front'?'selected':''}>Front</option><option value="back" ${row.side==='back'?'selected':''}>Back</option></select></label></div><label><input type="checkbox" name="${row.page}-ignored" ${row.ignored?'checked':''}> Exclude this cover sheet, duplicate, or unrelated page</label><details><summary>Recognized text and confidence</summary><pre class="pdf-text native-recognized-text" data-page="${row.page}">${esc([row.embeddedText,row.text,...(row.formFields||[]).map(field=>field.label+': '+field.value)].filter(Boolean).join('\n'))}</pre><label>Use highlighted text in<select name="${row.page}-use-field">${fieldNames.map(([label,key])=>`<option value="${key}">${esc(label)}</option>`).join('')}</select></label>${button('Use highlighted text','use-text',String(row.page))}<p>Engine confidence: ${row.confidence>=0?Math.round(row.confidence*100)+'%':'unavailable'}; orientation ${row.rotation||0}°. Field accuracy is unverified.</p></details></details>`).join('')}
      <label>Update existing case (single mode only)<select id="native-update"><option value="">Create a new case</option>${getData().cases.map(item=>`<option value="${esc(item.id)}">${esc(item.caseNumber)} · ${esc(getData().clients.find(c=>c.id===item.clientId)?.name||'')}</option>`).join('')}</select></label><p><label><input id="native-verified" type="checkbox"> I checked the client and recognized fields against the original.</label></p><div class="inline-actions">${button('Recheck page matches','reconcile')}${button('Approve selected validated cases','approve')}${button('Approve validated batch','approve-all')}${button('Save corrections for later','save-review')}</div></form>`);
    if(job.reviewConfig){document.getElementById('native-client').value=prior?.clientId||job.reviewConfig.clientId||job.clientId||'';document.getElementById('native-mode').value=mode;document.querySelector('[name="expected"]').value=job.reviewConfig.expected||'';document.querySelector('[name="batchName"]').value=job.reviewConfig.name||job.filename;}
    reconcile();
  }
  function readRows(){
    const form=document.getElementById('native-review');if(!form)return rows;
    return rows.map(row=>{
      const values=Object.fromEntries(fieldNames.map(([,key])=>[key,form.elements[`${row.page}-${key}`].value.trim()])),edited=new Set(row.editedFields||[]);
      for(const [key,value]of Object.entries(values))if(value!==(key==='captionDefendant'&&sameParty(row[key],row.party)?'':String(row[key]||'').trim()))edited.add(key);
      return {...row,...unifiedPartyFields(row,values),editedFields:[...edited],conflicts:(row.conflicts||[]).filter(key=>!edited.has(key)&&!['servedUpon','captionPlaintiff'].includes(key)),side:form.elements[`${row.page}-side`].value,ignored:form.elements[`${row.page}-ignored`].checked};
    });
  }
  function writeRows(){const form=document.getElementById('native-review');for(const row of rows)for(const [,key]of fieldNames)form.elements[`${row.page}-${key}`].value=row[key]||'';}
  async function reprocess(){
    if(processing)throw new Error('Pause the current scan first.');
    rows=readRows();const reviewConfig={mode:document.getElementById('native-mode').value,clientId:document.getElementById('native-client').value,expected:Number(document.querySelector('[name="expected"]').value),name:document.querySelector('[name="batchName"]').value};
    const saved=await rpc('save-job',{id:currentJob.id,state:'ready',reviewRows:savedReviewRows(rows),reviewConfig});await process(saved,true);
  }
  function useText(page){
    const selection=window.getSelection(),pre=selection?.anchorNode?.parentElement?.closest('.native-recognized-text'),end=selection?.focusNode?.parentElement?.closest('.native-recognized-text');
    if(!selection||pre!==end||pre?.dataset.page!==String(page))throw new Error('Highlight the needed value in this page’s recognized text first.');
    const form=document.getElementById('native-review'),key=form.elements[`${page}-use-field`].value,label=fieldNames.find(([,name])=>name===key)?.[0];let value=selection.toString().trim();
    if(!value)throw new Error('Highlight a value first.');
    if(/date|deadline|assignedOn/i.test(key)){value=extractCaseFields(label+': '+value).suggested[key]||'';if(!value)throw new Error('Select a complete date, such as 12/31/2026.');}
    else if(key==='address')value=value.replace(/\s*\n\s*/g,', ');
    if(value.length>(key==='address'?400:200))throw new Error('Select only the needed field value.');
    const targetPage=document.getElementById('native-mode').value==='single'?(rows.find(row=>!row.ignored)?.page||page):page;
    form.elements[`${targetPage}-${key}`].value=value;rows=readRows();rows.find(row=>row.page===Number(targetPage)).evidence[key]={page:Number(page),method:'Selected recognized text',text:value};selection.removeAllRanges();reconcile();toast('Highlighted text placed in '+label+'. Verify before approval.');
  }
  function fillMissing(){
    const before=readRows();rows=fillMissingRecognizedFields(before,currentJob,fieldNames.map(([,key])=>key),document.getElementById('native-mode').value);
    const form=document.getElementById('native-review');let count=0;
    for(const row of rows)for(const [,key]of fieldNames){const input=form.elements[`${row.page}-${key}`];if(input.value!==row[key]&&row[key]){input.value=row[key];count++;}}
    reconcile();toast(count?`${count} missing field${count===1?'':'s'} filled. Verify against the original.`:'No additional fields could be identified. Check the original and enter missing values.');
  }
  function reconcile(){
    rows=readRows();const expected=Number(document.querySelector('[name="expected"]')?.value)||0;
    const single=document.getElementById('native-mode').value==='single';
    for(const name of ['expected','batchName'])document.querySelector(`[name="${name}"]`)?.closest('.form-field')?.classList.toggle('hidden',single);
    document.querySelector('[data-native-action="approve-all"]')?.classList.toggle('hidden',single);
    const approve=document.querySelector('[data-native-action="approve"]');if(approve)approve.textContent=single?'Save reviewed assignment':'Approve selected validated cases';
    if(single){const first=rows.find(row=>!row.ignored),required=[['caseNumber','case number'],['party','person to serve'],['address','service address'],['court','court']],missing=required.filter(([key])=>!first?.[key]).map(([,label])=>label);
      document.getElementById('native-pair-summary').innerHTML=`<h3>Single assignment · ${rows.filter(row=>!row.ignored).length} included page(s)</h3><p>Review the combined fields on the first included page. Summons/service-instrument fields take priority over cover letters and supporting filings. Suggestions identify their source page when it differs.</p>${packetContext(rows).service.length?`<p>Primary service document: ${esc(packetContext(rows).service.map(item=>'page '+item.page+' · '+item.serviceInstrument).join('; '))}. Missing recipient details are left for review rather than copied from a cover letter.</p>`:'<p class="notice warning">No service-document heading was identified. Check the original and verify which pages contain the summons.</p>'}${first?.caseReferences?.length?`<p>Case references in this packet: ${esc(first.caseReferences.join(', '))}. The summons case number takes priority over references in supporting papers.</p>`:''}${missing.length?`<p class="notice warning">Missing: ${esc(missing.join(', '))}. Try re-scanning the original, or use highlighted recognized text.</p>`:'<p class="notice good">Core fields have suggestions. Verify each value against the original.</p>'}`;return;
    }
    const {packets,issues}=reconcilePages(rows,expected),imported=new Set(getData().nativeImports?.find(item=>item.id===currentJob.id)?.caseNumbers||[]);
    document.getElementById('native-pair-summary').innerHTML=`<h3>${packets.length} matched pairs</h3>${packets.map(packet=>`<p><label><input type="checkbox" name="native-selected" value="${esc(packet.caseNumber)}" ${imported.has(packet.caseNumber)?'disabled':'checked'}> ${esc(packet.caseNumber)} · pages ${packet.pages.join(' / ')}${imported.has(packet.caseNumber)?' · already imported':''}</label></p>`).join('')}<h3>Exceptions</h3>${issues.length?issues.map(issue=>`<p class="notice warning">${esc(issue.kind)}${issue.caseNumber?' · '+esc(issue.caseNumber):''}${issue.field?' · '+esc(issue.field):''}${issue.pages?' · pages '+issue.pages.join(', '):''}${issue.expected!==undefined?' · expected '+issue.expected+', found '+issue.found:''}</p>`).join(''):'<p class="notice good">Counts and page pairing reconciled.</p>'}`;
  }
  async function approve(all=false){
    if(!document.getElementById('native-verified').checked)throw new Error('Verify the client and fields against the original before approval.');
    rows=readRows();const mode=document.getElementById('native-mode').value,expected=Number(document.querySelector('[name="expected"]').value),clientId=document.getElementById('native-client').value;
    if(mode==='batch'&&(!Number.isInteger(expected)||expected<1||expected>1000))throw new Error('Enter the expected batch count from the assignment.');
    const selected=[...document.querySelectorAll('[name="native-selected"]:checked:not(:disabled)')].map(input=>input.value);
    let result;const success=await change(data=>{result=importReviewedJob(data,currentJob,{clientId,rows,expected,selected,mode,clientOverrideVerified:!!document.getElementById('native-reassign')?.checked,updateId:document.getElementById('native-update').value,name:document.querySelector('[name="batchName"]').value,approveAll:all},new Date().toISOString());});
    if(!success)return;
    const imported=getData().nativeImports.find(item=>item.id===currentJob.id)?.caseNumbers.length||0;
    const updating=!!document.getElementById('native-update').value;
    await rpc('save-job',{id:currentJob.id,state:mode==='single'||imported>=expected?'reviewed':'partial',clientId,reviewRows:savedReviewRows(rows),reviewConfig:{clientId,expected,mode}});await home();toast(`${result.created} reviewed case${result.created===1?'':'s'} ${updating?'updated':'saved'}.`);
  }
  function readerCurrent(reader){return !!reader&&fieldReaders.get(reader.targetPage)===reader&&reader.epoch===epoch&&getData()&&reader.target.isConnected&&document.getElementById('native-review')?.elements[`${reader.targetPage}-retry-field`]?.value===reader.key;}
  function rememberRegion(reader){
    if(!validRegion(reader.box))return;
    const row=rows.find(item=>item.page===Number(reader.targetPage));row.evidence[reader.key]={...row.evidence[reader.key],page:reader.sourcePage,cropBox:[...reader.box],rotation:reader.rotation};
  }
  function drawRegion(reader){
    const overlay=reader.target.querySelector('.field-crop-box'),box=reader.box,stage=reader.target.querySelector('.field-crop-stage');
    if(!overlay)return;
    overlay.hidden=!box;if(box){overlay.style.left=box[0]/10+'%';overlay.style.top=box[1]/10+'%';overlay.style.width=(box[2]-box[0])/10+'%';overlay.style.height=(box[3]-box[1])/10+'%';}
    stage.classList.toggle('selecting',reader.armed);
    reader.target.querySelector('[data-native-action="run-field"]').disabled=!box||reader.working||!reader.image?.naturalWidth;
    reader.target.querySelector('[data-native-action="select-field-area"]').disabled=!reader.image?.naturalWidth;
    reader.target.querySelector('.field-region-status').textContent=reader.armed?'Drag across the field on the image.':box?'Highlighted area will be read. Adjust it if needed.':'No field area is known. Select it on the image or enter its edges below.';
    for(const [i,name]of ['left','top','right','bottom'].entries())reader.target.querySelector(`[name="${reader.targetPage}-crop-${name}"]`).value=box?Math.round(box[i])/10:'';
  }
  function invalidateReader(reader){reader.version++;reader.working=false;reader.result=null;reader.target.querySelector('.field-read-result').replaceChildren();}
  async function loadFieldPage(reader){
    invalidateReader(reader);const version=reader.version;reader.image=null;reader.target.querySelector('.field-crop-stage').innerHTML='<p>Loading original page…</p>';
    reader.target.querySelector('[data-native-action="run-field"]').disabled=true;reader.target.querySelector('[data-native-action="select-field-area"]').disabled=true;
    const result=await rpc('preview',{documentId:currentJob.documentId,page:reader.sourcePage});if(!readerCurrent(reader)||version!==reader.version)return;
    const stage=reader.target.querySelector('.field-crop-stage');stage.innerHTML=`<img alt="Select ${esc(reader.label)} on original page ${reader.sourcePage}" draggable="false" src="data:image/jpeg;base64,${esc(result.image)}"><div class="field-crop-box" hidden></div>`;reader.image=stage.querySelector('img');
    const ready=()=>{if(readerCurrent(reader)){stage.style.width=`min(100%, ${55*reader.image.naturalWidth/reader.image.naturalHeight}vh)`;drawRegion(reader);}};reader.image.addEventListener('load',ready);if(reader.image.naturalWidth)ready();
    const point=event=>{const rect=reader.image.getBoundingClientRect();return [(event.clientX-rect.left)*1000/rect.width,(event.clientY-rect.top)*1000/rect.height];};
    stage.addEventListener('pointerdown',event=>{if(!reader.armed||!reader.image.naturalWidth)return;event.preventDefault();reader.anchor=point(event);stage.setPointerCapture(event.pointerId);invalidateReader(reader);reader.box=null;drawRegion(reader);});
    stage.addEventListener('pointermove',event=>{if(!reader.anchor)return;reader.box=selectionBox(reader.anchor,point(event));drawRegion(reader);});
    const end=event=>{if(!reader.anchor)return;reader.box=selectionBox(reader.anchor,point(event));reader.anchor=null;reader.armed=false;rememberRegion(reader);drawRegion(reader);};
    stage.addEventListener('pointerup',end);stage.addEventListener('pointercancel',()=>{reader.anchor=null;reader.armed=false;drawRegion(reader);});drawRegion(reader);
  }
  async function readField(page){
    rows=readRows();const row=rows.find(item=>item.page===Number(page)),form=document.getElementById('native-review'),key=form.elements[`${page}-retry-field`].value,region=fieldRegion(currentJob,row,key),label=readableFields.find(([,name])=>name===key)?.[0]||key;
    const target=document.getElementById('field-read-'+page),reader={targetPage:String(page),key,label,sourcePage:region.page,box:region.box,rotation:region.rotation??currentJob.pages.find(item=>item.page===region.page)?.rotation??0,target,epoch,version:0,armed:false};fieldReaders.set(String(page),reader);
    target.innerHTML=`<h4>${esc(label)} · select the original field area</h4><label>Original source page<select name="${page}-crop-page">${currentJob.pages.map(item=>`<option value="${item.page}" ${item.page===region.page?'selected':''}>Page ${item.page}</option>`).join('')}</select></label><p class="field-region-status"></p><div class="field-crop-stage"></div><div class="inline-actions">${button('Select area on image','select-field-area',String(page))}${button('Read selected area','run-field',String(page))}</div><details><summary>Adjust selection edges (%)</summary><div class="form-grid">${['left','top','right','bottom'].map(name=>input(name,`${page}-crop-${name}`,'','number')).join('')}</div></details><div class="field-read-result"></div>`;
    target.querySelector('[data-native-action="run-field"]').disabled=true;
    target.querySelector(`[name="${page}-crop-page"]`).addEventListener('change',async event=>{reader.sourcePage=Number(event.target.value);reader.rotation=currentJob.pages.find(item=>item.page===reader.sourcePage)?.rotation||0;reader.box=null;reader.armed=false;try{await loadFieldPage(reader);}catch(error){if(readerCurrent(reader))toast(error.message);}});
    for(const input of target.querySelectorAll('input[type="number"]')){input.min='0';input.max='100';input.step='0.1';input.addEventListener('change',()=>{invalidateReader(reader);const values=['left','top','right','bottom'].map(name=>target.querySelector(`[name="${page}-crop-${name}"]`).value);reader.box=values.every(value=>value!=='')?selectionBox(values.slice(0,2).map(value=>Number(value)*10),values.slice(2).map(value=>Number(value)*10)):null;rememberRegion(reader);drawRegion(reader);});}
    await loadFieldPage(reader);
  }
  async function runField(page){
    const reader=fieldReaders.get(String(page));if(!reader||!readerCurrent(reader)||!validRegion(reader.box))throw new Error('Select this field’s area on the original page first.');
    invalidateReader(reader);reader.working=true;const version=reader.version,box=[...reader.box],source=currentJob.pages.find(item=>item.page===reader.sourcePage);rememberRegion(reader);drawRegion(reader);
    const target=reader.target.querySelector('.field-read-result');target.textContent='Reading the selected area…';
    try{const result=await rpc('read-field',{documentId:currentJob.documentId,page:reader.sourcePage,box,rotation:reader.rotation,field:reader.key});if(!readerCurrent(reader)||reader.version!==version)return;
      const choices=cropReadChoices(reader.key,result);reader.result={version,box,text:result.text||'',choices};const existing=pageChoices.get(Number(page))||{};pageChoices.set(Number(page),{...existing,[reader.key]:[...choices.map(item=>({...item,page:reader.sourcePage,score:9,rank:9,agreement:item.methods.length,evidence:{page:reader.sourcePage,cropBox:box,method:'Field region read',text:item.value}})),...(existing[reader.key]||[])].slice(0,8)});refreshChoices(reader.key);target.innerHTML=`<p>${esc(reader.label)} · original page ${reader.sourcePage}</p><img alt="Selected ${esc(reader.label)} area" style="max-width:100%;height:auto" src="data:image/jpeg;base64,${esc(result.image)}"><label>Suggested reads for ${esc(reader.label)}<select name="${page}-crop-choices"><option value="">Choose or edit a read…</option>${choices.map((item,index)=>`<option value="${index}">${esc(item.value)} · ${esc(item.methods.join(' / '))}</option>`).join('')}</select></label><label>Review only this field’s text<textarea name="${page}-field-read-text">${esc(choices[0]?.value||result.text||'')}</textarea></label>${button('Use corrected field text','apply-field',String(page))}`;
    }finally{if(readerCurrent(reader)&&reader.version===version){reader.working=false;drawRegion(reader);}}
  }
  function applyField(page){
    const reader=fieldReaders.get(String(page));if(!readerCurrent(reader)||!reader.result||reader.result.version!==reader.version)throw new Error('Read the selected field area again before applying it.');
    const form=document.getElementById('native-review'),key=reader.key,value=normalizeReviewValue(key,form.elements[`${page}-field-read-text`].value);if(value===null)throw new Error(DATE_FIELDS.includes(key)?'Choose or enter one valid date before applying it.':'Enter front or back before applying the page side.');form.elements[`${page}-${key}`].value=value;rows=readRows();const row=rows.find(row=>row.page===Number(page));row.evidence[key]={...row.evidence[key],page:reader.sourcePage,cropBox:[...reader.result.box],method:'Reviewed selected field area',text:form.elements[`${page}-${key}`].value};reconcile();toast('Field text applied. Verify before saving.');
  }
  async function preview(page){const image=await rpc('preview',{documentId:currentJob.documentId,page:Number(page)}),target=document.getElementById('native-page-'+page);if(target){target.closest('details').open=true;target.innerHTML=`<img alt="Original page ${page}" style="width:100%;height:auto" src="data:image/jpeg;base64,${image.image}">`;}}
  async function gmail(){
    if(processing){processingView();return;}
    await unlock();const accounts=getData().gmailAccounts||[];
    modal('Gmail Intake',`<p>Read-only access. Each imported document is reviewed before it becomes a case.</p>${button('Connect another Google account','connect')}${accounts.map(account=>`<div class="attempt-item"><strong>${esc(account.email)}</strong><p>${esc(account.labelName||account.label||'Label not selected')} · ${esc(getData().clients.find(c=>c.id===account.clientId)?.name||'Client not associated')}</p>${button('Select label / check assignments','account',account.email)}${button('Disconnect locally','disconnect',account.email)}${button('Revoke Google authorization','revoke',account.email)}</div>`).join('')}`);
  }
  async function connect(){const account=await rpc('connect');if(await change(data=>{const existing=(data.gmailAccounts??=[]).find(a=>a.email===account.email);if(!existing)data.gmailAccounts.push({email:account.email,label:'INBOX',labelName:'Inbox',clientId:'',authorizedAt:new Date().toISOString()});}))await accountPage(account.email);}
  async function accountPage(email){mailbox=email;messages=[];messagesContext=null;cursor='';const response=await rpc('labels',{email});if(mailbox!==email)return;labels=response.labels||[];const account=getData().gmailAccounts.find(a=>a.email===email);
    modal('Gmail Intake',`<p>${esc(email)} · Gmail read-only authorization confirmed.</p><form id="native-account"><div class="form-grid">${detail()}${clients(account.clientId)}<label>Gmail label<select id="native-label">${labels.map(label=>`<option value="${esc(label.id)}" ${label.id===account.label?'selected':''}>${esc(label.name)}</option>`).join('')}</select></label><label>Background interval (minutes)<input id="native-interval" type="number" value="${account.minutes||60}" min="15" max="1440"></label></div><p><label><input id="native-background" type="checkbox" ${account.background?'checked':''}> Allow periodic checks and generic notifications</label></p><p class="hint">Android may delay checks. This checks label metadata; documents download only when you open and review intake. Enable notification permission in Android settings.</p>${button('Save label and client association','save-account')}${button('Check assignments now','sync')}${button('Back to accounts','gmail')}</form><div id="native-messages"></div>`);
  }
  async function saveAccount(){
    const email=mailbox;const account=getData().gmailAccounts.find(a=>a.email===email),clientId=document.getElementById('native-client').value,label=document.getElementById('native-label').value,background=document.getElementById('native-background').checked;
    const minutes=Math.max(15,Math.min(1440,Number(document.getElementById('native-interval').value)||60));
    if(!clientId)throw new Error('Choose the client for this label. You can change it for future imports.');
    const labelName=labels.find(item=>item.id===label)?.name||label;
    await rpc('background',{email,label,enabled:background,minutes});
    if(!await change(data=>{Object.assign(data.gmailAccounts.find(a=>a.email===email),{clientId,label,labelName,background,minutes});}))throw new Error('Account settings were not saved.');
    toast('Gmail label and client association saved.');return {...account,email,clientId,label};
  }
  async function sync(more=false){
    const account=await saveAccount(),target=document.getElementById('native-messages');if(!target)return;target.textContent='Checking the selected Gmail label…';
    const response=await rpc('messages',{email:account.email,label:account.label,cursor:more?cursor:''});if(mailbox!==account.email||!target.isConnected)return;messagesContext={email:account.email,clientId:account.clientId,label:account.label};messages=more?[...messages,...response.messages]:response.messages;cursor=response.cursor;
    target.innerHTML=messages.map(message=>`<div class="attempt-item"><strong>${esc(message.subject||'No subject')}</strong><p>${esc(message.from||'')}</p><details><summary>Assignment text</summary><pre class="pdf-text">${esc(message.text)}</pre></details>${button('Review email fields','email-fields',message.id)}${message.attachments.map((attachment,index)=>button('Import '+attachment.filename,'download',message.id+':'+index)).join('')}</div>`).join('')+(cursor?button('Load more messages','more'):'')+(messages.length?'':'<p>No messages found in this label.</p>');
  }
  async function download(id){const [messageId,index]=id.split(':'),message=messages.find(m=>m.id===messageId),account=messagesContext;
    const attachment=message?.attachments[Number(index)];
    if(!account||!message||!attachment)throw new Error('Check assignments again before importing.');
    modal('Downloading attachment',`<p>Downloading ${esc(attachment.filename)} for ${esc(getData().clients.find(c=>c.id===account.clientId)?.name||'the selected client')} into encrypted private storage…</p>${button('Cancel download','cancel')}`);
    const job=await rpc('download',{email:account.email,messageId,...attachment,clientId:account.clientId,ocrEdge});await process(job);
  }
  async function disconnect(email,revoke){await rpc('disconnect',{email,revoke});await change(data=>{data.gmailAccounts=(data.gmailAccounts||[]).filter(a=>a.email!==email);});await gmail();}
  async function packet(document){await unlock();modal('Original document pages',`<p>${esc(document.filename)}</p><div class="inline-actions">${document.pages.length<=10?button('Print / save packet PDF','packet-print'):''}${document.jobId?button('Delete document from MTCS','delete-document',document.jobId):''}</div>${document.pages.map(page=>`<details class="attempt-item"><summary>Original page ${page}</summary>${button('Display original page','preview',String(page))}<div id="native-page-${page}"></div></details>`).join('')}`);currentJob={documentId:document.documentId};currentJob.packet=document;}
  document.addEventListener('change',event=>{
    const name=event.target.name||'';
    const crop=name.match(/^(\d+)-crop-choices$/);if(crop){const reader=fieldReaders.get(crop[1]),choice=reader?.result?.choices[Number(event.target.value)];if(event.target.value!==''&&choice)document.getElementById('native-review').elements[`${crop[1]}-field-read-text`].value=choice.value;}
    const match=name.match(/^(\d+)-(.+)-choices$/);if(match&&!crop){const row=rows.find(item=>item.page===Number(match[1])),key=match[2],form=document.getElementById('native-review');if(event.target.value==='blank')form.elements[`${row.page}-${key}`].value='';else if(event.target.value.startsWith('read:')){form.elements[`${row.page}-${key}`].value=event.target.value.slice(5);row.evidence[key]=JSON.parse(event.target.selectedOptions[0].dataset.evidence);}rows=readRows();reconcile();}
    if(/-ignored$/.test(name)){rows=readRows();reconcile();refreshChoices();}

    if(/-retry-field$/.test(event.target.name||'')){const page=event.target.name.split('-')[0];fieldReaders.delete(page);const target=document.getElementById('field-read-'+page);if(target)target.replaceChildren();}
    if(event.target.id==='native-detail')ocrEdge=Number(event.target.value)||3200;
    if(event.target.id==='native-mode'){reviewMode=event.target.value;rows=readRows();if(event.target.value==='single'){rows=combineSingleRows(rows);writeRows();}reconcile();refreshChoices();}
    if(['native-client','native-label'].includes(event.target.id)&&document.getElementById('native-account')){
      messages=[];cursor='';messagesContext=null;const target=document.getElementById('native-messages');if(target)target.textContent='Selection changed. Check assignments to load this client and label.';
    }
  });
  document.addEventListener('click',event=>{
    const target=event.target.closest('[data-native-action]');if(!target||!getData())return;
    event.preventDefault();const action=target.dataset.nativeAction,id=target.dataset.id;
    const actions={home,gmail,connect,'read-field':()=>readField(id),'run-field':()=>runField(id),'select-field-area':()=>{const reader=fieldReaders.get(String(id));if(reader){invalidateReader(reader);reader.armed=true;drawRegion(reader);reader.image?.scrollIntoView({block:'center'});}},'apply-field':()=>applyField(id),'delete-document':()=>deleteDocument(id),'retry-delete':()=>finishDocumentDeletion(getData().pendingDocumentDeletes.find(item=>item.jobId===id)),'external-import':importExternal,'external-clear':clearExternal,pick:()=>pick(false),camera:()=>pick(true),job:()=>job(id),cancel:()=>rpc('cancel'),preview:()=>preview(id),reconcile,'fill-missing':fillMissing,reprocess,'use-text':()=>useText(id),
      approve:()=>approve(false),'approve-all':()=>approve(true),'save-review':async()=>{rows=readRows();await rpc('save-job',{id:currentJob.id,state:'ready',reviewRows:savedReviewRows(rows),reviewConfig:{clientId:document.getElementById('native-client').value,mode:document.getElementById('native-mode').value,expected:Number(document.querySelector('[name="expected"]').value),name:document.querySelector('[name="batchName"]').value}});toast('Review corrections saved.');},
      account:()=>accountPage(id),'save-account':saveAccount,sync:()=>sync(false),more:()=>sync(true),download:()=>download(id),disconnect:()=>disconnect(id,false),revoke:()=>disconnect(id,true),
      'email-fields':()=>{const message=messages.find(item=>item.id===id);reviewText(message.text,{mailbox,messageId:id,clientId:getData().gmailAccounts.find(a=>a.email===mailbox)?.clientId});},
      'packet-print':()=>rpc('print',{documentId:currentJob.documentId,pages:currentJob.packet.pages})};
    const ticket=epoch;Promise.resolve().then(()=>actions[action]?.()).catch(error=>{if(ticket===epoch&&getData())toast(error.message);});
  });
  return {home,gmail,unlock,lock,receive,packet,checkExternal,suggestAddresses:query=>rpc('address-suggest',{query})};
}
