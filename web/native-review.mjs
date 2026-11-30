import { extractCaseFields } from './intake.mjs';
import { recognizePage, reconcilePages } from './detainers.mjs';
import { duplicateCase, daysUntil } from './model.mjs';
import { uuid } from './vault.mjs';

export function recognizedRows(job) {
  return job.pages.map(page=>{
    const recognized=recognizePage(page),{suggested,conflicts}=extractCaseFields(page.text);
    const result={...recognized,...suggested,caseNumber:conflicts.includes('caseNumber')?'':suggested.caseNumber||recognized.caseNumber,conflicts};
    for(const key of conflicts)result[key]='';
    return result;
  });
}
export function fillMissingRecognizedFields(rows, job, fields) {
  const recognized=new Map(recognizedRows(job).map(row=>[row.page,row]));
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
    if(!rows[0]?.caseNumber?.trim()) throw new Error('Enter a case number.');
    packets=[{caseNumber:rows[0].caseNumber.trim().toUpperCase(),pages:job.pages.map(page=>page.page)}];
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
    if(existingNumbers.has(packet.caseNumber))throw new Error('This case has already been imported from this document.');
    const source=rows.find(row=>row.page===packet.pages[0])||rows[0];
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
    const fields=Object.fromEntries(['party','address','court','county','state','plaintiff','servedUpon','deadline','courtDate','assignedOn','documentType'].map(key=>[key,String(source[key]||'').trim()]));
    const document={jobId:job.id,documentId:job.documentId,sha256:job.sha256,filename:job.filename,pages:packet.pages,email:job.email,messageId:job.messageId,attachmentId:job.attachmentId};
    if(existing) {
      (existing.documents??=[]).push(document);
      for(const [key,value] of Object.entries(fields))if(value)existing[key]=value;
    } else data.cases.push({id:uuid(),clientId,batchId:batch?.id||'',type:mode==='batch'?'Detainer':/detainer/i.test(fields.documentType)?'Detainer':/\bDCS\b/i.test(fields.documentType)?'DCS':/summons|subpoena|complaint/i.test(fields.documentType)?'Civil':fields.documentType?'Other':source.type||'Other',...fields,
      caseNumber:packet.caseNumber,status:'Pending',attempts:[],returnSubmitted:false,closedAt:null,createdAt:now,
      emailRef:job.messageId||'',documents:[document],packetPages:packet.pages});
    existingNumbers.add(packet.caseNumber);
  }
  const record={id:job.id,sha256:job.sha256,sourceClientId:prior?.sourceClientId??job.clientId??'',clientId,caseNumbers:[...existingNumbers],reviewedAt:now,documentId:job.documentId};
  if(prior)Object.assign(prior,record);else imported.push(record);
  return {created:prepared.length,issues};
}
