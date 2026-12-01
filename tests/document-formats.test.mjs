import test from 'node:test';
import assert from 'node:assert/strict';
import {pageContext,preferredFieldRows,fieldPagePriority} from '../web/packet-context.mjs';
import {extractCaseFields} from '../web/intake.mjs';
import {STATES} from '../web/party-fields.mjs';
import {extractScannedFields} from '../web/layout-fields.mjs';
import {recognizedRows,combineSingleRows,restoreReviewedRows} from '../web/native-review.mjs';
const text=(heading='CIVIL SUMMONS',extra='')=>`${heading}\nCase No.: 26-CV-123\nCourt: Circuit Court\nCounty: Example\nState: Tennessee\nPlaintiff: Jordan Fictional\nRespondent: Avery Example\nService Address: 123 Example Road\nDemo Town, TN 11111\n${extra}`;
for(const title of ['CIVIL SUMMONS','SUMMONS AND COMPLAINT','COMPLAINT AND SUMMONS','ALIAS SUMMONS','SUMMONS IN A CIVIL ACTION','SUMMONS (CITACION JUDICIAL)','CITATION','CITATION IN A CIVIL CASE','ORIGINAL NOTICE','NOTICE TO APPEAR','SUBPOENA DUCES TECUM','WRIT OF GARNISHMENT','WRIT OF POSSESSION','ORDER TO SHOW CAUSE','RULE TO SHOW CAUSE','DISPOSSESSORY SUMMONS','DETAINER WARRANT','UNLAWFUL DETAINER SUMMONS','SMALL CLAIMS NOTICE','CIVIL WARRANT','ALIAS CIVIL WARRANT','JUVENILE SUMMONS','UNIFORM CIVIL SUMMONS','STATEMENT OF CLAIM AND SUMMONS','NOTICE OF SMALL CLAIM'])test(`classifies service title: ${title}`,()=>{
 const result=extractScannedFields({page:2,text:text(title)});assert.equal(result.serviceInstrument,title);assert.equal(result.pageRole,'service');assert.equal(result.suggested.party,'Avery Example');assert.equal(result.suggested.documentType,title);
});
test('letters, e-filing notices and return mentions cannot masquerade as a summons',()=>{
 for(const title of ['COVER LETTER','NOTICE TO FILER','SERVICE INSTRUCTIONS','AlaFile E-Notice','PROOF OF SERVICE','RETURN OF SERVICE']){
  const p=pageContext(`${title}\nThe summons and complaint are enclosed.\nSUMMONS\nRespondent: Counsel Fictional`);assert.equal(p.serviceInstrument,'');assert.notEqual(p.pageRole,'service');
 }
 const letter=pageContext('Dear Process Server:\nPlease serve the enclosed papers.\nSUMMONS');assert.equal(letter.pageRole,'cover');
 assert.equal(pageContext('SUMMONS\nSERVICE INSTRUCTIONS').pageRole,'service');
 assert.equal(pageContext('SUMMONS\nRespondent: Avery Example\nRETURN OF SERVICE').pageRole,'service');
});
test('summons on page one or after a cover establishes identity and source pages',()=>{
 for(const servicePage of [1,2,3]){
  const pages=Array.from({length:servicePage-1},(_,i)=>({page:i+1,text:text('COVER LETTER').replaceAll('Avery Example','Counsel Fictional').replaceAll('123 Example Road','999 Attorney Lane')}));
  pages.push({page:servicePage,text:text('SUMMONS')},{page:servicePage+1,text:text('VERIFIED PETITION').replaceAll('Avery Example','Historic Respondent').replaceAll('123 Example Road','888 Prior Street')});
  const rows=recognizedRows({pages}),first=combineSingleRows(rows)[0];assert.equal(first.party,'Avery Example');assert.equal(first.address,'123 Example Road, Demo Town, TN 11111');assert.equal(first.evidence.party.page,servicePage);assert.equal(first.documentType,'SUMMONS');assert.deepEqual(first.conflicts,[]);
 }
});
test('missing summons address never falls back to cover counsel, pleading or completed return',()=>{
 const pages=[{page:1,text:text('COVER LETTER')},{page:2,text:'SUMMONS\nCase No.: 26-CV-123\nRespondent: Avery Example'},...['VERIFIED PETITION','RETURN OF SERVICE'].map((heading,i)=>({page:i+3,text:text(heading)}))];
 const rows=recognizedRows({pages}),first=combineSingleRows(rows)[0];assert.equal(first.address,'');assert.deepEqual(preferredFieldRows(rows,'address'),[]);
 const saved=rows.map(row=>({...row}));saved[0].address='777 Deliberate Correction';saved[0].editedFields=['address'];assert.equal(combineSingleRows(restoreReviewedRows(rows,saved))[0].address,'777 Deliberate Correction');
 assert(fieldPagePriority(rows[1],'address')>fieldPagePriority(rows[0],'address'));
});
test('untitled same-case continuation can supply a missing summons service address',()=>{
 const rows=recognizedRows({pages:[{page:1,text:'SUMMONS\nCase No.: 26-CV-123\nRespondent: Avery Example'},{page:2,text:'Case No.: 26-CV-123\nService Address: 123 Example Road\nDemo Town, TN 11111'}]});const first=combineSingleRows(rows)[0];assert.equal(first.address,'123 Example Road, Demo Town, TN 11111');assert.equal(first.evidence.address.page,2);
});
test('state and county captions do not depend on one county template',()=>{
 for(const state of STATES.split('|')){
  const r=extractCaseFields(`IN THE SUPERIOR COURT OF THE STATE OF ${state}\nCOUNTY OF EXAMPLE\nCase No.: 26-CV-123`).suggested;assert.equal(r.state,state);assert.equal(r.county,'EXAMPLE');assert.equal(r.court,'SUPERIOR COURT');
 }
 const ca=extractCaseFields('SUPERIOR COURT OF CALIFORNIA, COUNTY OF EXAMPLE').suggested;assert.equal(ca.state,'CALIFORNIA');assert.equal(ca.county,'EXAMPLE');
 const federal=extractCaseFields('UNITED STATES DISTRICT COURT\nMIDDLE DISTRICT OF TENNESSEE').suggested;assert.equal(federal.court,'UNITED STATES DISTRICT COURT');assert.equal(federal.county,undefined);
 assert.equal(extractCaseFields('THE STATE OF TEXAS').suggested.state,'TEXAS');assert.equal(extractCaseFields('COMMONWEALTH OF VIRGINIA').suggested.state,'VIRGINIA');
 const unrecognized=extractCaseFields('SUPERIOR COURT OF JUSTICE').suggested;assert.equal(unrecognized.state,undefined);
});
test('index, cause and file number labels preserve varied case-number syntax',()=>{
 for(const [label,number] of [['Index No.','123456/2026'],['Cause Number','D-1-GN-26-001234'],['File No.','26-CV-456'],['Civil Action No.','1:26-cv-00123']]){
  const result=extractScannedFields({page:1,text:`CITATION\n${label}: ${number}`});assert.equal(result.suggested.caseNumber,number);
 }
});
test('directed recipient on a text-only summons stays distinct from caption defendant',()=>{
 const r=extractScannedFields({page:1,text:'SUMMONS\nCase No.: 26-CV-123\nPlaintiff: Jordan Fictional\nDefendant: Caption Fictional\nTO THE DEFENDANT: Avery Example\n123 Example Road\nDemo Town, TN 11111\nYou are hereby summoned.'});
 assert.equal(r.suggested.party,'Avery Example');assert.equal(r.suggested.address,'123 Example Road, Demo Town, TN 11111');assert.equal(r.suggested.servedUpon,'Avery Example');assert.equal(r.suggested.captionDefendant,'Caption Fictional');
 assert.equal(extractScannedFields({page:1,text:'COVER LETTER\nTO: Counsel Example\n999 Counsel Road\nDemo Town, TN 11111'}).suggested.servedUpon,undefined);
});
test('person-to-be-served labels work without restoring redundant fields',()=>{
 const r=extractCaseFields('Person to be served: Avery Example\nService Address: 123 Example Road\nDemo Town, TN 11111').suggested;assert.equal(r.party,'Avery Example');assert.equal(r.address,'123 Example Road, Demo Town, TN 11111');
});

test('bilingual and above-named defendant labels remain summons-scoped',()=>{
 for(const heading of ['NOTICE TO DEFENDANT (AVISO AL DEMANDADO):','TO THE ABOVE-NAMED DEFENDANT(S):','TO: (Name and address of defendant)']){
  const r=extractScannedFields({page:1,text:`SUMMONS\n${heading}\nAvery Example\n123 Example Road\nDemo Town, TN 11111\nYou are hereby summoned.`});assert.equal(r.suggested.party,'Avery Example');assert.equal(r.suggested.address,'123 Example Road, Demo Town, TN 11111');
 }
});

test('summons identity outranks a supplemental notice while its missing hearing date can be filled',()=>{
 const rows=recognizedRows({pages:[{page:1,text:text('SUMMONS')},{page:2,text:text('NOTICE OF HEARING','Court Date: 12/31/2026').replaceAll('Avery Example','Notice Recipient').replaceAll('123 Example Road','999 Notice Street')}]});const first=combineSingleRows(rows)[0];assert.equal(first.party,'Avery Example');assert.equal(first.address,'123 Example Road, Demo Town, TN 11111');assert.equal(first.documentType,'SUMMONS');assert.equal(first.courtDate,'2026-12-31');assert.equal(first.evidence.courtDate.page,2);assert.deepEqual(first.conflicts,[]);
});

test('explicit corrections on any included page remain authoritative over automatic page roles',()=>{
 const rows=recognizedRows({pages:[{page:1,text:text('COVER LETTER')},{page:2,text:text('SUMMONS')},{page:3,text:text('RETURN OF SERVICE')}]});rows[2].party='Deliberately Confirmed Recipient';rows[2].editedFields=['party'];const first=combineSingleRows(rows)[0];assert.equal(first.party,'Deliberately Confirmed Recipient');
});

test('positioned title survives a long flattened OCR text stream with a merged heading',()=>{
 const r=extractScannedFields({page:2,text:'Merged form header with unreadable title\n'+Array.from({length:70},()=> 'Procedural instruction line.').join('\n'),lines:[{text:'SUMMONS',box:[300,30,600,50],source:'pdf-text'},{text:'Respondent: Avery Example',box:[50,150,450,170],source:'pdf-text'}]});assert.equal(r.serviceInstrument,'SUMMONS');assert.equal(r.suggested.party,'Avery Example');
});
