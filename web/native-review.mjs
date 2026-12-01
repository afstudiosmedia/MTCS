import { recognizePage, reconcilePages } from './detainers.mjs';
import { duplicateCase, daysUntil } from './model.mjs';
import { uuid } from './vault.mjs';
import {packetContext,preferredFieldRows} from './packet-context.mjs';
import {unifiedPartyFields} from './review-fields.mjs';
export const REVIEW_FIELDS=['caseNumber','party','address','court','county','state','plaintiff','captionPlaintiff','captionDefendant','servedUpon','deadline','courtDate','assignedOn','documentType','receivedBy','receivedFor'];
export function savedReviewRows(rows){return rows.map(row=>Object.fromEntries(['page','side','ignored','editedFields','evidence',...REVIEW_FIELDS].filter(key=>row[key]!==undefined).map(key=>[key,row[key]])));}

export function inferredReviewMode(rows){
  return packetContext(rows).single?'single':'batch';
}
export function restoreReviewedRows(rows,saved=[]){
  const previous=new Map(saved.map(row=>[row.page,row]));
  return rows.map(row=>{
    const old=previous.get(row.page);if(!old)return row;
    const edited=old.editedFields||REVIEW_FIELDS.filter(key=>String(old[key]||'').trim());
    const result={...row,ignored:!!old.ignored,side:old.side||row.side,editedFields:edited,evidence:{...row.evidence}};
    for(const key of REVIEW_FIELDS)if(edited.includes(key)){
      result[key]=old[key]||'';result.conflicts=result.conflicts.filter(field=>field!==key);
      result.evidence[key]={page:row.page,...row.evidence?.[key],...old.evidence?.[key],method:'Saved review value',text:result[key]};
    }
    for(const key of Object.keys(old.evidence||{}))if(old.evidence?.[key]?.cropBox)result.evidence[key]={...result.evidence[key],page:old.evidence[key].page,cropBox:old.evidence[key].cropBox};
    return result;
  });
}
export function combineSingleRows(rows,keepFirst=false){
  const result=rows.map(row=>({...row,evidence:{...row.evidence},conflicts:[...(row.conflicts||[])]})),active=result.filter(row=>!row.ignored),first=active[0];
  if(!first)return result;
  const regions=Object.fromEntries(Object.entries(first.evidence||{}).filter(([,value])=>value.cropBox));
  const context=packetContext(active);
  for(const key of REVIEW_FIELDS){
    if(first.editedFields?.includes(key)||keepFirst&&String(first[key]||'').trim())continue;
    const sources=preferredFieldRows(active,key).map(row=>({...row}));
    first[key]='';first.conflicts=first.conflicts.filter(field=>field!==key);
    if(sources.some(row=>row.conflicts.includes(key))){first[key]='';if(!first.conflicts.includes(key))first.conflicts.push(key);continue;}
    const values=new Map();
    for(const row of sources){const value=String(row[key]||'').trim();if(value&&!row.conflicts.includes(key))values.set(value.replace(/\s+/g,' ').toLowerCase(),{row,value});}
    if(values.size===1){const {row,value}=values.values().next().value;first[key]=value;first.evidence[key]=row.evidence?.[key]||{page:row.page,method:'Other page in this assignment',text:value};first.conflicts=first.conflicts.filter(field=>field!==key);}
    else if(values.size>1){first[key]='';if(!first.conflicts.includes(key))first.conflicts.push(key);}
  }
  for(const [key,value]of Object.entries(regions))first.evidence[key]={...first.evidence[key],page:value.page,cropBox:value.cropBox};
  first.caseReferences=context.references;
  return result;
}

export function recognizedRows(job) {
  return job.pages.map(recognizePage);
}
export function needsOcrRefresh(rows){
  const active=rows.filter(row=>!row.ignored),first=combineSingleRows(active)[0];
  return active.some(row=>row.engine==='pdf-text')&&(!first?.party||!first?.address)&&!active.some(row=>row.editedFields?.some(key=>['party','address'].includes(key)));
}
export function fillMissingRecognizedFields(rows, job, fields,mode='batch') {
  const parsed=recognizedRows(job),recognized=new Map((mode==='single'?combineSingleRows(parsed):parsed).map(row=>[row.page,row]));
  return rows.map(row=>{
    const found=recognized.get(row.page),updated={...row};
    for(const field of fields)if(!String(row[field]||'').trim() && found?.[field] && !found.conflicts.includes(field))updated[field]=found[field];
    return updated;
  });
}
export function importReviewedJob(data,job,options,now) {
  const {clientId,rows,expected,selected,mode,updateId}=options;
  if(!['single','batch'].includes(mode))throw new Error('Choose a valid review mode.');
  if(mode==='batch'&&(!Number.isInteger(expected)||expected<1||expected>1000))throw new Error('Enter a valid expected batch count.');
  if(!data.clients.some(client=>client.id===clientId)) throw new Error('Select the correct client account.');
  const imported=data.nativeImports??=[];
  const prior=imported.find(item=>item.id===job.id);
  if(prior && prior.clientId!==clientId) throw new Error('This document is already associated with another client.');
  if(!prior&&job.clientId&&job.clientId!==clientId&&!options.clientOverrideVerified)throw new Error('This import belongs to another client account. Explicitly approve the pending-document reassignment first.');
  const existingNumbers=new Set(prior?.caseNumbers||[]);
  let packets,issues=[];
  if(updateId&&mode!=='single')throw new Error('Existing-case updates require single-assignment mode.');
  if(mode==='single') {
    const active=rows.filter(row=>!row.ignored),first=active[0];
    if(!packetContext(active).single)throw new Error('This document contains different case numbers. Use batch review or exclude unrelated pages.');
    if(!first?.caseNumber?.trim()) throw new Error('Enter a case number.');
    const primary=packetContext(active).primary;
    if(primary&&first.caseNumber.trim().toUpperCase()!==primary)throw new Error('The reviewed case number differs from the service instrument. Correct the page numbers or exclude unrelated pages.');
    packets=[{caseNumber:first.caseNumber.trim().toUpperCase(),pages:active.map(row=>row.page)}];
  } else {
    const review=reconcilePages(rows,expected);issues=review.issues;
    packets=review.packets.filter(packet=>selected.includes(packet.caseNumber));
    if(!packets.length) throw new Error('Select at least one validated case pair.');
    if(packets.some(packet=>existingNumbers.has(packet.caseNumber)))throw new Error('This case has already been imported from this document.');
    for(const packet of packets) if(issues.some(issue=>['duplicate-page','duplicate-side','missing-side','unassigned-page','conflicting-field'].includes(issue.kind)
        && issue.pages?.some(page=>packet.pages.includes(page)))) throw new Error('Resolve the selected case’s duplicated or unmatched pages first.');
    if(options.approveAll&&issues.length) throw new Error('Resolve all batch exceptions or approve individual validated cases.');
    if(options.approveAll&&packets.length!==review.packets.filter(packet=>!existingNumbers.has(packet.caseNumber)).length)throw new Error('Select every remaining validated case, or use individual approval.');
  }
  const prepared=packets.map(packet=>{
    if(existingNumbers.has(packet.caseNumber)&&!updateId)throw new Error('This case has already been imported from this document. Choose its explicit update action.');
    const source={...(rows.find(row=>row.page===packet.pages[0])||rows[0])};
    // Reviewed fields on the return/back page must not disappear at save time.
    if(mode==='batch')for(const key of REVIEW_FIELDS)if(!source[key]){
      const values=[...new Set(rows.filter(row=>packet.pages.includes(row.page)).map(row=>String(row[key]||'').trim()).filter(Boolean))];
      if(values.length===1)source[key]=values[0];
    }
    for(const key of ['deadline','courtDate','assignedOn'])if(source[key]&&daysUntil(source[key])===null)throw new Error('Correct the '+key+' date.');
    const existing=updateId?data.cases.find(item=>item.id===updateId):null;
    if(updateId&&(!existing||existing.clientId!==clientId||existing.caseNumber.trim().toUpperCase()!==packet.caseNumber))throw new Error('Choose an existing case with the same client and case number.');
    if(duplicateCase(data,clientId,packet.caseNumber,updateId||''))throw new Error('This case already exists for this client. Choose its update action explicitly.');
    return {packet,source,existing};
  });
  let batch=null;
  if(mode==='batch') {
    batch=data.batches.find(item=>item.nativeJobId===job.id);
    if(!batch){batch={id:uuid(),nativeJobId:job.id,name:options.name||job.filename,clientId,expected,pdfPages:job.pages.length,
      source:job.messageId||job.filename,createdAt:now,notes:'Reviewed on-device OCR; original preserved.',nativeDocumentId:job.documentId};data.batches.push(batch);}
    if(batch.clientId!==clientId)throw new Error('Batch client cannot change.');
    batch.expected=expected;batch.nativeExceptions=issues;batch.nativeIgnoredPages=rows.filter(row=>row.ignored).map(row=>row.page);
  }
  for(const {packet,source,existing} of prepared) {
    const fields=unifiedPartyFields(source,Object.fromEntries(REVIEW_FIELDS.filter(key=>key!=='caseNumber').map(key=>[key,String(source[key]||'').trim()])));
    const references=mode==='single'?packetContext(rows).references:[...new Set(rows.filter(row=>packet.pages.includes(row.page)).flatMap(row=>row.caseReferences||[]))];
    const document={jobId:job.id,documentId:job.documentId,sha256:job.sha256,filename:job.filename,pages:packet.pages,email:job.email,messageId:job.messageId,attachmentId:job.attachmentId};
    if(existing) {
      if(!(existing.documents??=[]).some(item=>item.jobId===document.jobId&&item.documentId===document.documentId))existing.documents.push(document);
      for(const [key,value] of Object.entries(fields))if(value)existing[key]=value;
      existing.caseReferences=[...new Set([...(existing.caseReferences||[]),...references])];
    } else data.cases.push({id:uuid(),clientId,batchId:batch?.id||'',type:mode==='batch'?'Detainer':/detainer/i.test(fields.documentType)?'Detainer':/\bDCS\b/i.test(fields.documentType)?'DCS':/summons|subpoena|complaint|citation|writ|civil warrant|notice|order to show cause|rule to show cause/i.test(fields.documentType)?'Civil':fields.documentType?'Other':source.type||'Other',...fields,
      caseNumber:packet.caseNumber,status:'Pending',attempts:[],returnSubmitted:false,closedAt:null,createdAt:now,
      emailRef:job.messageId||'',documents:[document],packetPages:packet.pages,caseReferences:references});
    existingNumbers.add(packet.caseNumber);
  }
  const record={id:job.id,sha256:job.sha256,sourceClientId:prior?.sourceClientId??job.clientId??'',clientId,caseNumbers:[...existingNumbers],reviewedAt:now,documentId:job.documentId};
  if(prior)Object.assign(prior,record);else imported.push(record);
  return {created:prepared.length,issues};
}
