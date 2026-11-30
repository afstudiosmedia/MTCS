import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyData} from '../web/model.mjs';
import {recognizedRows,importReviewedJob} from '../web/native-review.mjs';
import {reconcilePages} from '../web/detainers.mjs';
import {extractCaseFields} from '../web/intake.mjs';
const now='2026-11-30T00:00:00Z';
const fixture=()=>{
 const data=emptyData();data.clients.push({id:'office-a',name:'Fictional A'},{id:'office-b',name:'Fictional B'});
 const job={id:'job-fictional',documentId:'doc-fictional',filename:'fictional.pdf',sha256:'fictional-hash',clientId:'office-a',pages:[]};
 for(let i=1;i<=50;i++)for(const side of [1,2])job.pages.push({page:job.pages.length+1,text:`Case: 26-FAKE-${String(i).padStart(3,'0')}\nPage ${side} of 2\n${side===1?'Detainer warrant\nDefendant: Fictional Person '+i+'\nService Address: '+i+' Fictional Lane\nCourt: Example Sessions Court\nCounty: Imaginary\nCourt Date: 12/15/2026\nService Deadline: 12/10/2026':'Return of service'}`,fingerprint:`page-${i}-${side}`,uncertain:false});
 const rows=recognizedRows(job),selected=reconcilePages(rows,50).packets.map(p=>p.caseNumber);
 return {data,job,rows,options:{clientId:'office-a',mode:'batch',rows,expected:50,selected,approveAll:true}};
};
test('100 fictional recognized pages create exactly 50 reviewed cases and original page links',()=>{
 const {data,job,options}=fixture();assert.equal(data.cases.length,0);
 assert.equal(importReviewedJob(data,job,options,now).created,50);assert.equal(data.cases.length,50);
 for(const item of data.cases){assert.equal(item.clientId,'office-a');assert.equal(item.deadline,'2026-12-10');assert.equal(item.courtDate,'2026-12-15');assert.equal(item.attempts.length,0);assert.equal(item.returnSubmitted,false);assert.equal(item.documents[0].pages.length,2);assert.equal(item.documents[0].documentId,'doc-fictional');}
 assert.throws(()=>importReviewedJob(data,job,options,now),/already been imported/);
});
test('batch front/back validation detects missing, extra, duplicated, conflicting and reordered pages',()=>{
 const {rows}=fixture();assert.equal(reconcilePages(rows,50).issues.length,0);
 assert(reconcilePages(rows.slice(1),50).issues.some(i=>i.kind==='missing-side'));
 assert(reconcilePages([...rows,{page:101,text:'Cover',side:'',caseNumber:'',fingerprint:'cover'}],50).issues.some(i=>i.kind==='unassigned-page'));
 assert(reconcilePages([...rows,{...rows[0],page:101}],50).issues.some(i=>i.kind==='duplicate-page'));
 const mismatch=structuredClone(rows);mismatch[1].caseNumber='26-FAKE-OTHER';assert(reconcilePages(mismatch,50).issues.some(i=>i.kind==='missing-side'));
 const reordered=structuredClone(rows);reordered[1].page=102;assert(reconcilePages(reordered,50).issues.some(i=>i.kind==='out-of-order'));
});
test('conflicting case numbers stay unknown and dates are not invented',()=>{
 const row=recognizedRows({pages:[{page:1,text:'Case: FAKE-001\nCase: FAKE-002\nDetainer warrant',fingerprint:'one'}]})[0];assert.equal(row.caseNumber,'');
 const {suggested}=extractCaseFields('Recipient Name: Fictional Person\nService Deadline: 2/30/2027\nAssignment Date: 11/29/2026\nDocument Type: Subpoena');
 assert.equal(suggested.party,'Fictional Person');assert.equal(suggested.assignedOn,'2026-11-29');assert.equal(suggested.deadline,undefined);
});
test('individual approvals preserve unresolved pages and disallow duplicate or wrong-client imports',()=>{
 const {data,job,options}=fixture();options.rows[1].caseNumber='';options.selected=[options.rows[2].caseNumber];options.approveAll=false;
 importReviewedJob(data,job,options,now);assert.equal(data.cases.length,1);assert.equal(data.nativeImports[0].caseNumbers.length,1);
 assert.throws(()=>importReviewedJob(data,job,{...options,clientId:'office-b'},now),/another client/);
 assert.throws(()=>importReviewedJob(data,job,{...options,selected:[options.rows[0].caseNumber]},now),/Select at least one/);
});
test('explicit single-case update preserves attempts and client isolation',()=>{
 const {data,job,options}=fixture();job.pages=job.pages.slice(0,2);const rows=recognizedRows(job);
 const single={clientId:'office-a',mode:'single',rows,selected:[],expected:1};importReviewedJob(data,job,single,now);
 const item=data.cases[0];item.attempts.push({id:'attempt',outcome:'No answer'});job.id='job-second';job.documentId='doc-second';
 assert.throws(()=>importReviewedJob(data,job,single,now),/already exists/);
 importReviewedJob(data,job,{...single,updateId:item.id},now);assert.equal(item.attempts.length,1);assert.equal(item.documents.length,2);
});
test('conflicting court dates on matching page numbers block case approval',()=>{
 const {data,job,options}=fixture();options.rows[1].courtDate='2026-12-16';
 assert(reconcilePages(options.rows,50).issues.some(issue=>issue.kind==='conflicting-field'&&issue.field==='courtDate'));
 assert.throws(()=>importReviewedJob(data,job,options,now),/duplicated or unmatched/);assert.equal(data.cases.length,0);
});
test('whole-batch approval requires all remaining cases to be selected',()=>{
 const {data,job,options}=fixture();options.selected=options.selected.slice(0,1);
 assert.throws(()=>importReviewedJob(data,job,options,now),/Select every remaining/);assert.equal(data.cases.length,0);
});
test('manual document-type correction controls assignment category and affidavit defaults',async()=>{
 const {affidavitDefaults}=await import('../web/affidavit.mjs');const {data,job}=fixture();job.pages=job.pages.slice(0,1);const rows=recognizedRows(job);rows[0].documentType='Subpoena';
 importReviewedJob(data,job,{clientId:'office-a',mode:'single',rows,selected:[],expected:1},now);
 assert.equal(data.cases[0].type,'Civil');assert.equal(affidavitDefaults(data.cases[0]).documents,'Subpoena');assert.equal(data.cases[0].documents.length,1);
});
test('pending client correction requires explicit approval and remains isolated after import',()=>{
 const {data,job,options}=fixture();const corrected={...options,clientId:'office-b'};
 assert.throws(()=>importReviewedJob(data,job,corrected,now),/another client/);assert.equal(data.cases.length,0);
 importReviewedJob(data,job,{...corrected,clientOverrideVerified:true},now);assert(data.cases.every(item=>item.clientId==='office-b'));assert.equal(data.nativeImports[0].sourceClientId,'office-a');
 assert.throws(()=>importReviewedJob(data,job,{...options,clientOverrideVerified:true},now),/another client/);
});
