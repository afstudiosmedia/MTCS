import test from 'node:test';import assert from 'node:assert/strict';import{reviseAttempt,removeAttempt,queueDocumentDeletion}from '../web/records.mjs';
test('editing a reported attempt preserves identity, resets reporting, reopens return and invalidates draft snapshots',()=>{
 const old={id:'attempt-one',when:'2026-11-30T10:00:00Z',outcome:'Served',recipient:'Morgan Fictional',reported:true,reportedAt:'old',enteredAt:'old'};
 const item={attempts:[old],status:'Served',returnSubmitted:true,closedAt:'old',returnDrafts:[{id:'draft-one',attempt:{...old}}]};
 reviseAttempt(item,'attempt-one',{id:'new-id',when:old.when,outcome:'No answer',recipient:'',notes:'Corrected'});
 assert.equal(item.attempts[0].id,'attempt-one');assert.equal(item.attempts[0].reported,false);assert.equal(item.attempts[0].reportedAt,undefined);assert.equal(item.attempts[0].enteredAt,undefined);assert.equal(item.status,'Attempted');assert.equal(item.returnSubmitted,false);assert.equal(item.closedAt,null);assert.equal(item.returnDrafts[0].stale,true);assert.equal(item.returnDrafts[0].attempt.recipient,'Morgan Fictional');
 removeAttempt(item,'attempt-one');assert.equal(item.attempts.length,0);assert.equal(item.status,'Pending');assert.throws(()=>removeAttempt(item,'missing'),/no longer exists/);
});
test('deleting one shared document import unlinks all affected cases but retains cases, attempts, other documents and a retry marker',()=>{
 const document={jobId:'job-one',documentId:'doc-one',filename:'fictional.pdf'},other={jobId:'job-two',documentId:'doc-two'};
 const data={cases:[{id:'one',attempts:[{id:'attempt'}],documents:[document,other]},{id:'two',documents:[document]}],batches:[{nativeJobId:'job-one',nativeDocumentId:'doc-one',name:'Batch'}],nativeImports:[{id:'job-one'},{id:'job-two'}],pendingNativeJobs:[{id:'job-one'}]};
 queueDocumentDeletion(data,document);queueDocumentDeletion(data,document);assert.equal(data.pendingDocumentDeletes.length,1);assert.equal(data.cases.length,2);assert.equal(data.cases[0].attempts.length,1);assert.deepEqual(data.cases[0].documents,[other]);assert.equal(data.cases[1].documents.length,0);assert.equal(data.batches[0].nativeDocumentId,undefined);assert.equal(data.batches[0].name,'Batch');assert.deepEqual(data.nativeImports,[{id:'job-two'}]);assert.equal(data.pendingNativeJobs.length,0);
});
