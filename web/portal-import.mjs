import {extractCaseFields} from './intake.mjs';
import {daysUntil,TYPES} from './model.mjs';

export const MAX_PORTAL_TEXT=80000;
const text=(value,max=400)=>String(value??'').trim().slice(0,max);
export function portalUrl(raw){
 const url=new URL(raw);
 if(url.protocol!=='https:'||url.username||url.password||url.port||!url.hostname.includes('.')||/^(?:[\d.]+|.*\.local|.*\.localhost|localhost|appassets\.androidplatform\.net)$/i.test(url.hostname))throw new Error('Enter the company’s HTTPS portal address.');
 url.search='';url.hash='';return url.href;
}
export function portalJobId(raw,sourceUrl=''){
 const labels=[...String(raw).matchAll(/^(?:serve\s*manager\s+)?(?:job|work\s*order|assignment)\s*(?:id|number|no\.?|#)\s*[:#]?\s*\n?\s*([\w-]{1,80})\s*$/gim)].map(match=>match[1]);
 const unique=[...new Set(labels)];if(unique.length>1)throw new Error('Open one assignment before importing. Several job numbers were found.');
 // ServeManager UI job numbers differ from the internal ID in its URL. Never substitute the URL ID.
 return unique[0]||'';
}
export function portalSuggestions(raw){
 if(typeof raw!=='string'||raw.length>MAX_PORTAL_TEXT)throw new Error('Job text is missing or too large. Import one assignment at a time.');
 const parsed=extractCaseFields(raw,true),fields={...parsed.suggested};
 const instructions=raw.match(/^(?:special instructions|service instructions|instructions)\s*:\s*([^\n]+)(?:\n(?![A-Z][\w ]{0,30}:)[^\n]+)*/im)?.[0];
 if(instructions)fields.notes=instructions.replace(/^[^:]+:\s*/, '').slice(0,4000);
 for(const key of parsed.conflicts)delete fields[key];
 return {fields,conflicts:[...new Set(parsed.conflicts)],jobId:portalJobId(raw)};
}
export function findPortalCase(data,clientId,jobId){
 return data.cases.find(item=>item.clientId===clientId&&item.portalSource?.jobId===jobId);
}
export function savePortalAssignment(data,{clientId,jobId,sourceUrl,fields,confirmedCompany,caseId='',id,now=new Date().toISOString(),allowMissingCaseNumber=false}){
 const client=data.clients.find(item=>item.id===clientId);if(!client)throw new Error('The selected company account no longer exists.');
 if(!confirmedCompany)throw new Error('Confirm the company account shown on this assignment.');
 jobId=text(jobId,80);if(!jobId)throw new Error('Enter the original job number shown by the company.');
 sourceUrl=sourceUrl?portalUrl(sourceUrl):'';
 const sameJob=findPortalCase(data,clientId,jobId),old=caseId?data.cases.find(item=>item.id===caseId):null;
 if(caseId&&(!old||old.clientId!==clientId))throw new Error('The selected assignment belongs to another account or was removed.');
 if(sameJob&&sameJob.id!==caseId)throw new Error('This job is already imported. Reopen its import to review changes.');
 if(old?.portalSource&&(old.portalSource.jobId!==jobId||old.portalSource.system!==client.system))throw new Error('The original job number or platform changed. Cancel and start a new import.');
 const caseNumber=text(fields.caseNumber,160),party=text(fields.party,200);
 if((!caseNumber&&!allowMissingCaseNumber)||!party)throw new Error('Review the case number and person to serve before saving.');
 // Multiple jobs may share a court case. Unlinked existing cases need a deliberate link, never an automatic merge.
 const unlinked=caseNumber&&data.cases.find(item=>item.clientId===clientId&&item.id!==caseId&&!item.portalSource&&item.caseNumber.toLowerCase()===caseNumber.toLowerCase());
 if(unlinked)throw new Error('An existing assignment has this case number. Select it under “Link an existing assignment” or review it before importing.');
 for(const name of ['deadline','courtDate','assignedOn'])if(fields[name]&&daysUntil(fields[name])===null)throw new Error('Review the '+name+' date.');
 const values={};for(const [key,max] of Object.entries({caseNumber:160,party:200,address:400,plaintiff:200,court:160,county:120,state:80,documentType:400,notes:4000,deadline:10,courtDate:10,assignedOn:10}))values[key]=text(fields[key],max);
 if(old){
  // An import must not rewrite facts used by attempts or an existing affidavit.
  const active=old.attempts?.length||old.returnDrafts?.length||old.returnSubmitted||old.closedAt;
  if(active&&Object.entries(values).some(([key,value])=>value!==(old[key]||'')))throw new Error('This job already has service or return activity. Review changes through Edit case so its history stays accurate.');
 }
 const item={...(old||{}),...values,id:old?.id||id,clientId,type:TYPES.includes(fields.type)?fields.type:old?.type||'Civil',batchId:old?.batchId||'',status:old?.status||'Pending',returnSubmitted:old?.returnSubmitted||false,closedAt:old?.closedAt||null,attempts:old?.attempts||[],createdAt:old?.createdAt||now,
  portalSource:{system:client.system,jobId,url:sourceUrl,importedAt:old?.portalSource?.importedAt||now,reviewedAt:now}};
 if(!item.id)throw new Error('Missing assignment identifier.');
 if(old)data.cases[data.cases.indexOf(old)]=item;else data.cases.push(item);
 return item;
}
