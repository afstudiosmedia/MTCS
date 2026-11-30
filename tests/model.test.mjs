import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyData,localDate,shiftDate,daysUntil,parseBulkRows,duplicateCase,batchStatus,stats,openActions,validateData} from '../web/model.mjs';

test('a new vault has no made-up cases',()=>{
 const db=emptyData();assert.equal(db.cases.length,0);assert.deepEqual(stats(db),{active:0,due:0,returns:0,unreported:0,completed:0});
});
test('detainer reconciliation tracks two scanned pages per case and incomplete batches',()=>{
 const db=emptyData();db.batches.push({id:'batch-1',expected:17,pdfPages:34});
 for(let i=0;i<16;i++)db.cases.push({id:'c'+i,batchId:'batch-1',status:'Pending',returnSubmitted:false,attempts:[],caseNumber:'X'+i});
 let b=batchStatus(db.batches[0],db);assert.equal(b.actual,16);assert.equal(b.countMismatch,true);assert.equal(b.pageMismatch,false);
 db.batches[0].pdfPages=33;b=batchStatus(db.batches[0],db);assert.equal(b.pageMismatch,true);
 db.cases.push({id:'c16',batchId:'batch-1',status:'Pending',returnSubmitted:false,attempts:[],caseNumber:'X16'});
 assert.equal(batchStatus(db.batches[0],db).countMismatch,false);
});
test('deadline priority keeps overdue cases above ordinary work, while leaving untouched jobs visible',()=>{
 const db=emptyData();db.clients.push({id:'client',name:'Fictional client'});
 db.cases.push({id:'a',clientId:'client',status:'Pending',caseNumber:'UNTOUCHED',attempts:[],returnSubmitted:false});
 db.cases.push({id:'b',clientId:'client',status:'Attempted',caseNumber:'URGENT',deadline:shiftDate(-2),attempts:[],returnSubmitted:false});
 db.cases.push({id:'c',clientId:'client',status:'Served',caseNumber:'DONE',deadline:shiftDate(-3),returnSubmitted:true,attempts:[]});
 const actions=openActions(db);assert.equal(actions[0].caseNumber,'URGENT');assert.equal(actions[1].caseNumber,'UNTOUCHED');
 assert.equal(stats(db).active,2);assert.equal(stats(db).due,1);
});
test('bulk intake rejects ambiguous rows and invalid dates',()=>{
 assert.equal(parseBulkRows('ABC-1 | Party A | Address | 2026-12-01\nABC-2 | Party B').length,2);
 assert.throws(()=>parseBulkRows(' | Missing case number'),/Line 1/);
 assert.throws(()=>parseBulkRows('CASE | PARTY | ADDRESS | 2026-02-30'),/invalid deadline/);
});
test('per-client duplicate numbers are detected case insensitively',()=>{
 const db=emptyData();db.cases.push({id:'old',clientId:'one',caseNumber:'A-22',attempts:[]});
 assert.equal(duplicateCase(db,'one','a-22'),true);
 assert.equal(duplicateCase(db,'two','a-22'),false);
 assert.equal(duplicateCase(db,'one','A-22','old'),false);
});
test('backup schema rejects missing or duplicate records',()=>{
 const db=emptyData();assert.equal(validateData(db),db);
 assert.throws(()=>validateData({schema:2,cases:[],clients:[],batches:[]}),/Unsupported/);
 db.clients.push({id:'same'});db.batches.push({id:'same'});
 assert.throws(()=>validateData(db),/duplicate/);
});
