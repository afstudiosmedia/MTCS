/** Consume actual ML Kit output from the fixed fictional Android fixture, then simulate owner correction. */
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {emptyData} from '../web/model.mjs';
import {recognizedRows,importReviewedJob} from '../web/native-review.mjs';
import {reconcilePages} from '../web/detainers.mjs';
const path=process.argv[2];if(!path)throw new Error('Pass the fictional Android OCR result JSON path.');
const job=JSON.parse(await readFile(path,'utf8'));
assert.equal(job.fixtureOnly,true);assert.equal(job.filename,'fictional-50-detainers.pdf');assert.equal(job.pages.length,100);assert.equal(job.state,'ready');assert.match(job.sha256,/^[a-f0-9]{64}$/);
assert(job.rawExactCaseIds>=90,'Raw recognition is below the declared fictional-fixture acceptance floor.');
const rows=recognizedRows(job),before=reconcilePages(rows,50);let correctedPages=0;
for(const row of rows){
 const caseIndex=Math.ceil(row.page/2),front=row.page%2===1;
 const expected={caseNumber:`26-FAKE-${String(caseIndex).padStart(3,'0')}`,side:front?'front':'back'};
 if(front)Object.assign(expected,{party:`Fictional Person ${caseIndex}`,address:`${caseIndex} Fictional Lane`,court:'Example Sessions Court',county:'Imaginary',state:'Tennessee',plaintiff:'Fictional Company',courtDate:'2026-12-15',deadline:'2026-12-10'});
 if(Object.entries(expected).some(([key,value])=>row[key]!==value))correctedPages++;
 // Explicit simulated human review against the known fictional original; production never sees this answer key.
 Object.assign(row,expected);row.ignored=false;
}
const data=emptyData();data.clients.push({id:'fictional-office',name:'Fictional test office'});assert.equal(data.cases.length,0);
const selected=Array.from({length:50},(_,i)=>`26-FAKE-${String(i+1).padStart(3,'0')}`);
const result=importReviewedJob(data,job,{clientId:'fictional-office',rows,expected:50,selected,mode:'batch',approveAll:true},'2026-11-30T00:00:00Z');
assert.equal(result.created,50);assert.equal(data.cases.length,50);assert.equal(new Set(data.cases.map(c=>c.caseNumber)).size,50);
for(let i=1;i<=50;i++){
 const item=data.cases.find(c=>c.caseNumber===`26-FAKE-${String(i).padStart(3,'0')}`);assert(item);assert.equal(item.clientId,'fictional-office');assert.equal(item.party,`Fictional Person ${i}`);assert.equal(item.address,`${i} Fictional Lane`);assert.equal(item.deadline,'2026-12-10');assert.equal(item.courtDate,'2026-12-15');assert.equal(item.attempts.length,0);assert.equal(item.status,'Pending');assert.equal(item.returnSubmitted,false);assert.deepEqual(item.documents[0].pages,[i*2-1,i*2]);assert.equal(item.documents[0].sha256,job.sha256);
}
console.log(JSON.stringify({result:'PASS',nativePages:100,rawExactCaseIds:job.rawExactCaseIds,initialPairingExceptions:before.issues.length,simulatedOwnerCorrectedPages:correctedPages,reviewedCases:50,manualReview:'Explicit simulation using the fixed fictional source. No case becomes active before this review.'},null,2));
