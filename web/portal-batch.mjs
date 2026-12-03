import {decryptData} from './vault.mjs';
import {portalUrl,savePortalAssignment,findPortalCase} from './portal-import.mjs';
export async function readPortalBatch(raw,phrase){
 if(typeof raw!=='string'||raw.length>10*1024*1024)throw new Error('Choose an encrypted job batch smaller than 10 MB.');
 const data=await decryptData(raw,phrase);
 if(data?.format!=='mtcs-portal-batch-v1'||data.source!=='ServeManager'||!Array.isArray(data.jobs)||!data.jobs.length||data.jobs.length>200||data.expectedJobs!==data.jobs.length)throw new Error('Not a complete MTCS job batch.');
 if(!['https://www.servemanager.com','https://app.servemanager.com'].includes(data.sourceOrigin))throw new Error('Unsupported job source.');
 const seen=new Set(),jobs=data.jobs.map(job=>{
  const url=portalUrl(job.url);if(new URL(url).origin!==data.sourceOrigin||!/^\/jobs\/\d+\/?$/.test(new URL(url).pathname)||!/^\d{1,80}$/.test(job.jobId)||seen.has(job.jobId))throw new Error('Invalid or duplicate source job identity.');seen.add(job.jobId);
  const fields={};for(const key of ['caseNumber','party','address','plaintiff','court','county','state','documentType','notes','deadline','courtDate','assignedOn','type']){if(job.fields?.[key]!==undefined&&typeof job.fields[key]!=='string')throw new Error('Invalid job field.');fields[key]=String(job.fields?.[key]||'').slice(0,key==='notes'?4000:400);}
  return {jobId:job.jobId,url,fields};
 });
 return {companyLabel:String(data.companyLabel||'').slice(0,120),createdAt:String(data.createdAt||''),jobs};
}
export function importPortalBatch(data,clientId,rows,{confirmedCompany,id,now}={}){
 const client=data.clients.find(item=>item.id===clientId);if(client?.system!=='ServeManager')throw new Error('Choose the ServeManager company account for this batch.');
 if(!confirmedCompany)throw new Error('Confirm the company account before importing.');
 if(!Array.isArray(rows)||!rows.length||rows.length>200)throw new Error('No reviewed assignments were selected.');
 // Work on a complete copy: no partial import if one record is invalid.
 const copy=structuredClone(data),seen=new Set();let added=0,skipped=0;
 for(const row of rows){
  if(seen.has(row.jobId))throw new Error('Duplicate job in this batch.');seen.add(row.jobId);
  if(findPortalCase(copy,clientId,row.jobId)){skipped++;continue;}
  savePortalAssignment(copy,{clientId,jobId:row.jobId,sourceUrl:row.url,fields:row.fields,confirmedCompany:true,id:id(),now,allowMissingCaseNumber:true});added++;
 }
 data.cases=copy.cases;return {added,skipped};
}
