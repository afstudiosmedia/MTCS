import test from 'node:test';
import assert from 'node:assert/strict';
import {extractScannedFields} from '../web/layout-fields.mjs';
import {recognizedRows,combineSingleRows,restoreReviewedRows,inferredReviewMode,importReviewedJob} from '../web/native-review.mjs';
import {emptyData} from '../web/model.mjs';
const line=(text,x,y,width=220,height=16,source='ocr')=>({text,box:[x,y,x+width,y+height],source});
const columns=()=>({page:1,text:'PLAINTIFF\nDEFENDANT / RESPONDENT\nFictional Company\nJordan Example\n999 Other Road\n123 Fictional Lane\nApt 4B\nDemo Town, TN 11111',lines:[
 line('PLAINTIFF',40,180,130),line('DEFENDANT / RESPONDENT',540,180,350),
 line('Fictional Company',40,215),line('Jordan Example',540,215),
 line('999 Other Road',40,245),line('123 Fictional Lane',540,245),
 line('Demo Town, KY 22222',40,275),line('Apt 4B',540,275),line('Demo Town, TN 11111',540,305),
 line('ATTORNEY FOR PLAINTIFF',40,360,300),line('Fictional Lawyer',40,390),line('888 Counsel Street',40,420),
]});
test('uses actual field positions when flattened OCR interleaves two party columns',()=>{
 const result=extractScannedFields(columns());assert.deepEqual(result.conflicts,[]);
 assert.equal(result.suggested.party,'Jordan Example');assert.equal(result.suggested.plaintiff,'Fictional Company');
 assert.equal(result.suggested.address,'123 Fictional Lane, Apt 4B, Demo Town, TN 11111');assert.equal(result.evidence.party.page,1);assert.deepEqual(result.evidence.party.box,[540,215,760,231]);
});
test('does not fill a blank defendant column with a plaintiff name from block order',()=>{
 const page=columns();page.lines=page.lines.filter(node=>node.box[0]<500||node.text==='DEFENDANT / RESPONDENT');
 const result=extractScannedFields(page);assert.equal(result.suggested.party,undefined);assert.equal(result.suggested.address,undefined);
});
test('spelled-out states and separate postal components remain part of the complete address',()=>{
 const page=columns();page.lines=page.lines.map(node=>node.text==='Demo Town, TN 11111'?{...node,text:'Demo Town, Tennessee 11111'}:node);
 assert.equal(extractScannedFields(page).suggested.address,'123 Fictional Lane, Apt 4B, Demo Town, Tennessee 11111');
 const labelFields={page:1,text:'',formFields:[{label:'Respondent Address',value:'123 Fictional Lane\nCity: Demo Town\nState: Tennessee\nZip Code: 11111'}]};
 assert.equal(extractScannedFields(labelFields).suggested.address,'123 Fictional Lane, Demo Town Tennessee 11111');
});
test('address-state cells in party columns do not become court jurisdiction',()=>{
 const page={page:1,text:'Respondent: Jordan Example\nState: KY',lines:[line('Respondent',500,100),line('Jordan Example',500,125),line('State:',500,160,60),line('KY',620,160)]};
 assert.equal(extractScannedFields(page).suggested.state,undefined);
 page.text='STATE OF TENNESSEE\nIN THE GENERAL SESSIONS COURT\n'+page.text;
 assert.equal(extractScannedFields(page).suggested.state,'TENNESSEE');
});
test('recognizes value above a caption role and standalone generic fields within its section',()=>{
 const above=extractScannedFields({page:1,text:'Jordan Example\nDefendant',lines:[line('Jordan Example',540,180),line('Defendant',540,205),line('123 Fictional Lane',540,240)]});
 assert.equal(above.suggested.party,'Jordan Example');assert.equal(above.suggested.address,'123 Fictional Lane');
 const generic=extractScannedFields({page:1,text:'',lines:[line('Respondent Information',500,100),line('Name',500,130,70),line('Jordan Example',620,130),line('Address',500,165,80),line('123 Fictional Lane',620,165),line('Demo Town, TN 11111',620,190)]});
 assert.equal(generic.suggested.party,'Jordan Example');assert.equal(generic.suggested.address,'123 Fictional Lane, Demo Town, TN 11111');
});
test('associates case numbers and valid dates printed to the right of separate labels',()=>{
 const result=extractScannedFields({page:1,text:'',lines:[line('Case No.',40,60,110),line('26-LAYOUT-001',220,60),line('Hearing Date',40,95,150),line('12/31/2026',220,95),line('Service Deadline',40,130,160),line('2/30/2027',220,130)]});
 assert.equal(result.suggested.caseNumber,'26-LAYOUT-001');assert.equal(result.suggested.courtDate,'2026-12-31');assert.equal(result.suggested.deadline,undefined);
});
test('PDF field values use their actual labels and take precedence over OCR substitutions',()=>{
 const result=extractScannedFields({page:1,text:'Respondent: J0rdan Example',formFields:[{label:'RespondentName',value:'Jordan Example'},{label:'Respondent Address',value:'123 Fictional Lane\nApt 4B\nDemo Town, TN 11111'},{label:'Court Date',value:'12/31/2026'},{label:'Text1',value:'Do not guess'}]});
 assert.equal(result.suggested.party,'Jordan Example');assert.equal(result.suggested.address,'123 Fictional Lane, Apt 4B, Demo Town, TN 11111');assert.equal(result.suggested.courtDate,'2026-12-31');assert.equal(result.evidence.party.method,'PDF form field');
});
test('conflicting fields at the same evidence level remain unresolved',()=>{
 const result=extractScannedFields({page:1,text:'',formFields:[{label:'Respondent Name',value:'Jordan Example'},{label:'Defendant Name',value:'Avery Fictional'}]});
 assert.equal(result.suggested.party,undefined);assert(result.conflicts.includes('party'));
});
test('splits widely separated OCR words before matching neighboring columns',()=>{
 const page=columns();page.lines=[{text:'PLAINTIFF DEFENDANT',box:[40,180,900,196],words:[{text:'PLAINTIFF',box:[40,180,180,196]},{text:'DEFENDANT',box:[540,180,700,196]}]},...page.lines.slice(2)];
 const result=extractScannedFields(page);assert.equal(result.suggested.party,'Jordan Example');assert.equal(result.suggested.address,'123 Fictional Lane, Apt 4B, Demo Town, TN 11111');
});
test('a multipage assignment combines unique fields and records their real source pages',()=>{
 const job={pages:[{page:1,text:'Court: Example Court\nCounty: Fictional'},{page:2,text:'Case No. 26-LAYOUT-001\nRespondent\nJordan Example'},{page:3,text:'Service Address: 123 Fictional Lane\nDemo Town, TN 11111'}]};
 const rows=recognizedRows(job);assert.equal(inferredReviewMode(rows),'single');const combined=combineSingleRows(rows);
 assert.equal(combined[0].caseNumber,'26-LAYOUT-001');assert.equal(combined[0].party,'Jordan Example');assert.equal(combined[0].address,'123 Fictional Lane, Demo Town, TN 11111');assert.equal(combined[0].evidence.party.page,2);assert.equal(combined[0].evidence.address.page,3);assert.equal(rows[0].party,'');
 const data=emptyData();data.clients.push({id:'fictional'});job.id='job-fictional';job.documentId='doc-fictional';
 importReviewedJob(data,job,{mode:'single',clientId:'fictional',rows:combined},'2026-11-30T00:00:00Z');
 assert.equal(data.cases[0].party,'Jordan Example');assert.equal(data.cases[0].address,'123 Fictional Lane, Demo Town, TN 11111');assert.deepEqual(data.cases[0].documents[0].pages,[1,2,3]);
});
test('cross-page contradictions and per-page ambiguity are not silently merged',()=>{
 const rows=recognizedRows({pages:[{page:1,text:'Case: 26-A001\nRespondent: Jordan Example'},{page:2,text:'Case: 26-A001\nRespondent: Avery Fictional'}]});
 const combined=combineSingleRows(rows);assert.equal(combined[0].party,'');assert(combined[0].conflicts.includes('party'));
 const ambiguous=recognizedRows({pages:[{page:1,text:'Respondent: Jordan Example\nRespondent: Avery Fictional'},{page:2,text:'Respondent: Jordan Example'}]});assert.equal(combineSingleRows(ambiguous)[0].party,'');
});
test('fresh recognition fills saved blank fields and preserves explicit corrections, including deliberate blanks',()=>{
 const fresh=recognizedRows({pages:[{page:1,text:'Case: 26-A001\nRespondent: Jordan Example\nService Address: 123 Fictional Lane'}]});
 const old=[{page:1,party:'Corrected Fictional Name',address:'',court:'',editedFields:['party','court'],ignored:false}];
 const restored=restoreReviewedRows(fresh,old);assert.equal(restored[0].party,'Corrected Fictional Name');assert.equal(restored[0].address,'123 Fictional Lane');assert.equal(restored[0].court,'');assert(restored[0].editedFields.includes('court'));
});
test('batch saves agreed fields from a back page instead of dropping them',()=>{
 const data=emptyData();data.clients.push({id:'fictional'});const job={id:'job-one',documentId:'doc-one',pages:[{page:1,text:'Case: 26-A001\nDetainer warrant\nRespondent: Jordan Example'},{page:2,text:'Case: 26-A001\nReturn of service\nService Address: 123 Fictional Lane'}]};
 importReviewedJob(data,job,{mode:'batch',clientId:'fictional',rows:recognizedRows(job),expected:1,selected:['26-A001'],approveAll:true},'2026-11-30T00:00:00Z');assert.equal(data.cases[0].address,'123 Fictional Lane');
});
test('explicitly updating a re-scanned existing import preserves history and does not duplicate document links',()=>{
 const data=emptyData();data.clients.push({id:'fictional'});const job={id:'job-one',documentId:'doc-one',pages:[{page:1,text:'Case: 26-A001\nRespondent: Jordan Example'}]};
 const options={mode:'single',clientId:'fictional',rows:recognizedRows(job)};importReviewedJob(data,job,options,'2026-11-30T00:00:00Z');
 const item=data.cases[0];item.attempts.push({id:'original-attempt'});options.rows[0].address='123 Fictional Lane';
 importReviewedJob(data,job,{...options,updateId:item.id},'2026-11-30T00:00:00Z');assert.equal(item.address,'123 Fictional Lane');assert.equal(item.attempts.length,1);assert.equal(item.documents.length,1);
});
test('reads full county, plaintiff and recipient values across large intra-field word gaps',()=>{
 const p={page:1,text:'',lines:[line('County:',40,50,100),line('DE',200,50,40),line('KALB',300,50,100),line('PLAINTIFF',40,160,150),line('DEFENDANT',540,160,150),line('NORTH',40,190,80),line('RIVER APARTMENTS LLC',180,190,300),line('SARAH',540,190,70),line('MARIE',665,190,80),line('EXAMPLE',805,190,130)]};
 const r=extractScannedFields(p);assert.equal(r.suggested.county,'DE KALB');assert.equal(r.suggested.plaintiff,'NORTH RIVER APARTMENTS LLC');assert.equal(r.suggested.party,'SARAH MARIE EXAMPLE');
});
test('joins split street and city/state/ZIP lines and wrapped uppercase party names',()=>{
 const p={page:1,text:'',lines:[line('DEFENDANT',500,100),line('MORGAN',500,130,90),line('FICTIONAL',500,153,120),line('123 Example',500,190,130),line('Lane',690,190,70),line('Apt 4B',815,190,90),line('Demo Town,',500,215,130),line('TN 11111',690,215,150)]};
 const r=extractScannedFields(p);assert.equal(r.suggested.party,'MORGAN FICTIONAL');assert.equal(r.suggested.address,'123 Example Lane Apt 4B, Demo Town, TN 11111');
});
test('completes an inline field without absorbing the next labeled field',()=>{
 const r=extractScannedFields({page:1,text:'',lines:[line('Plaintiff: NORTH',40,100,150),line('RIVER LLC',240,100,180),line('County:',500,100,100),line('FICTIONAL',650,100,180)]});assert.equal(r.suggested.plaintiff,'NORTH RIVER LLC');assert.equal(r.suggested.county,'FICTIONAL');
});
test('completes inline county/plaintiff/recipient values when OCR drops label colons',()=>{
 const result=extractScannedFields({page:1,text:'',lines:[line('County DE',40,60,170),line('KALB',275,60,100),line('Plaintiff NORTH',40,120,170),line('RIVER LLC',275,120,180),line('Recipient SARAH',500,190,180),line('MARIE EXAMPLE',740,190,210)]});
 assert.equal(result.suggested.county,'DE KALB');assert.equal(result.suggested.plaintiff,'NORTH RIVER LLC');assert.equal(result.suggested.party,'SARAH MARIE EXAMPLE');
});
test('a separated address label does not duplicate its street or drop its aligned city line',()=>{
 const r=extractScannedFields({page:1,text:'',lines:[line('Respondent',500,100),line('Morgan Fictional',500,125),line('Service Address:',500,160,150),line('123 Example Lane',700,160,230),line('Demo Town, TN 11111',700,185,250)]});assert.equal(r.suggested.address,'123 Example Lane, Demo Town, TN 11111');assert(!r.conflicts.includes('address'));
});
test('a genuine inline street keeps an indented city continuation',()=>{
 const r=extractScannedFields({page:1,text:'',lines:[line('Service Address: 123 Example Lane',40,100,600),line('Demo Town, TN 11111',280,125,300)]});assert.equal(r.suggested.address,'123 Example Lane, Demo Town, TN 11111');
});
