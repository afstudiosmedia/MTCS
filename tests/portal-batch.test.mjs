import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyData,caseLabel,caseMatches} from '../web/model.mjs';
import {encryptData} from '../web/vault.mjs';
import {readPortalBatch,importPortalBatch} from '../web/portal-batch.mjs';
const phrase='Fictional transfer phrase';
const bundle=()=>({format:'mtcs-portal-batch-v1',source:'ServeManager',sourceOrigin:'https://www.servemanager.com',expectedJobs:2,companyLabel:'Fictional Agency',jobs:[{jobId:'10001',url:'https://www.servemanager.com/jobs/1',fields:{caseNumber:'',party:'Fictional One',address:'123 Example St',deadline:'2026-12-07'}},{jobId:'10002',url:'https://www.servemanager.com/jobs/2',fields:{caseNumber:'EXAMPLE-CV-1',party:'Fictional Two',address:'456 Example St',deadline:'2026-12-08'}}]});
const vault=()=>({...emptyData(),clients:[{id:'sm-a',system:'ServeManager',name:'Fictional A'},{id:'sm-b',system:'ServeManager',name:'Fictional B'}]});
test('encrypted job batches decrypt with the transfer phrase and reject wrong phrases',async()=>{
 const plain=bundle(),raw=await encryptData(plain,phrase);assert(!raw.includes('Fictional One'));const opened=await readPortalBatch(raw,phrase);assert.equal(opened.jobs.length,2);assert.equal(opened.jobs[0].fields.caseNumber,'');await assert.rejects(readPortalBatch(raw,'Wrong fictional phrase'),/Incorrect/);
});
test('batch validation rejects partial counts, duplicate IDs, wrong origins and malformed fields',async()=>{
 for(const modify of [item=>item.expectedJobs++,item=>item.jobs[1].jobId=item.jobs[0].jobId,item=>item.jobs[0].url='https://elsewhere.example/jobs/1',item=>item.jobs[0].fields.party={},item=>item.source='Unknown']){
  const data=bundle();modify(data);await assert.rejects(readPortalBatch(await encryptData(data,phrase),phrase));
 }
});
test('missing court reference remains blank while source job stays searchable and displayable',()=>{
 const data=vault();let count=0;const rows=bundle().jobs;assert.deepEqual(importPortalBatch(data,'sm-a',rows,{confirmedCompany:true,id:()=>String(++count)}),{added:2,skipped:0});assert.equal(data.cases[0].caseNumber,'');assert.equal(caseLabel(data.cases[0]),'Job 10001');assert(caseMatches(data.cases[0],'10001'));assert.equal(data.cases[0].attempts.length,0);
});
test('repeated imports preserve local attempts and separate identical jobs in different accounts',()=>{
 const data=vault();let count=0;const options={confirmedCompany:true,id:()=>String(++count)};importPortalBatch(data,'sm-a',bundle().jobs,options);data.cases[0].attempts=[{id:'local-attempt',outcome:'No answer',when:'2026-12-03T16:00:00Z',reported:false}];const before=structuredClone(data.cases);
 assert.deepEqual(importPortalBatch(data,'sm-a',bundle().jobs,options),{added:0,skipped:2});assert.deepEqual(data.cases,before);importPortalBatch(data,'sm-b',bundle().jobs,options);assert.equal(data.cases.length,4);
});
test('invalid later row leaves the entire vault unchanged and company confirmation is mandatory',()=>{
 const data=vault(),before=structuredClone(data),rows=bundle().jobs;rows[1].fields.party='';assert.throws(()=>importPortalBatch(data,'sm-a',rows,{confirmedCompany:true,id:()=>crypto.randomUUID()}));assert.deepEqual(data,before);assert.throws(()=>importPortalBatch(data,'sm-a',bundle().jobs,{id:()=>crypto.randomUUID()}),/Confirm/);
});
