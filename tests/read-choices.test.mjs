import test from 'node:test';import assert from 'node:assert/strict';import{recognizePage}from '../web/detainers.mjs';import{cropReadChoices}from '../web/read-choices.mjs';import{FIELD_DEFINITIONS,normalizeReviewValue,unifiedPartyFields,sameParty}from '../web/review-fields.mjs';import{savedReviewRows}from '../web/native-review.mjs';
test('repeated OCR reads can repair a name but preserve the original spelling as a selectable candidate',()=>{
 const r=recognizePage({page:1,text:'Respondent: M0rgan Fictional',ocrAlternatives:[{text:'Respondent: Morgan Fictional',method:'Contrast OCR'},{text:'Respondent: Morgan Fictional',method:'Detailed OCR'}]});assert.equal(r.party,'Morgan Fictional');assert.equal(r.fieldChoices.party[0].agreement,2);assert(r.fieldChoices.party.some(item=>item.value==='M0rgan Fictional'));
});
test('duplicate detections from one OCR pass do not count as agreement',()=>{
 const r=recognizePage({page:1,text:'Respondent: Morgan Fictional',lines:[{text:'Respondent: Morgan Fictional',box:[10,20,400,40],source:'ocr'}]});assert.equal(r.fieldChoices.party.find(item=>item.value==='Morgan Fictional').agreement,1);
});
test('multiple date spellings normalize and ambiguous or impossible dates require a choice',()=>{
 for(const value of ['12/31/2026','December 31, 2026','2026-12-31'])assert.equal(normalizeReviewValue('courtDate',value),'2026-12-31');assert.equal(normalizeReviewValue('courtDate','2/30/2026'),null);assert.equal(normalizeReviewValue('deadline','12/30/2026 or 12/31/2026'),null);assert.equal(normalizeReviewValue('assignedOn',''),'');assert.equal(normalizeReviewValue('side','Return of service'),'back');
});
test('field crop dropdown ranks agreeing actual passes and includes disagreement',()=>{
 const list=cropReadChoices('party',{text:'M0rgan Fictional',alternatives:[{text:'Morgan Fictional',method:'Contrast'},{text:'Morgan Fictional',method:'Adaptive threshold'}]});assert.equal(list[0].value,'Morgan Fictional');assert.equal(list[0].methods.length,2);assert(list.some(item=>item.value==='M0rgan Fictional'));assert.equal(cropReadChoices('caseNumber',{text:'Court Case Number: 26-CIV-001'})[0].value,'26-CIV-001');
});
test('unified recipient and plaintiff fields retain aliases and a genuinely different caption respondent',()=>{
 const item=unifiedPartyFields({party:'Old typo',servedUpon:'Morgan Fictional'},{party:'Morgan Fictional',plaintiff:'Company',captionDefendant:'Alex Example'});assert.equal(item.party,item.servedUpon);assert.equal(item.plaintiff,item.captionPlaintiff);assert.equal(item.captionDefendant,'Alex Example');assert(item.recipientAliases.includes('Old typo'));assert(sameParty(' MORGAN  FICTIONAL ','Morgan Fictional'));
 const keys=FIELD_DEFINITIONS.map(([,key])=>key);assert(!keys.includes('servedUpon'));assert(!keys.includes('captionPlaintiff'));for(const key of ['caseNumber','courtDate','assignedOn','deadline','documentType','receivedBy','receivedFor'])assert(keys.includes(key));
});
test('saved review rows omit duplicate source text and candidate payloads while retaining selections',()=>{
 const row={page:1,party:'Morgan',side:'front',text:'large source',lines:[{}],fieldChoices:{party:[{}]},evidence:{party:{page:2,cropBox:[1,2,50,60]}},editedFields:['party']};const saved=savedReviewRows([row])[0];assert.equal(saved.text,undefined);assert.equal(saved.fieldChoices,undefined);assert.deepEqual(saved.evidence,row.evidence);assert.equal(saved.party,'Morgan');
});
test('repeated OCR variants never silently resolve two genuine respondents',()=>{
 const row=recognizePage({page:1,text:'Respondent: Morgan Fictional\nRespondent: Taylor Example',ocrAlternatives:[{text:'Respondent: Morgan Fictional',method:'Contrast'},{text:'Respondent: Morgan Fictional',method:'Detailed'}]});assert.equal(row.party,'');assert(row.conflicts.includes('party'));assert(row.fieldChoices.party.some(item=>item.value==='Taylor Example'));
});
test('explicit PDF text remains preferred over agreeing OCR substitutions',()=>{
 const row=recognizePage({page:1,text:'Respondent: M0rgan Fictional',formFields:[{label:'Respondent Name',value:'Morgan Fictional'}],ocrAlternatives:[{text:'Respondent: M0rgan Fictional',method:'Contrast'},{text:'Respondent: M0rgan Fictional',method:'Detailed'}]});assert.equal(row.party,'Morgan Fictional');assert(row.fieldChoices.party.some(item=>item.value==='M0rgan Fictional'));
});
test('OCR confusions in field labels are repaired without changing party or address spellings',async()=>{
 const {extractScannedFields}=await import('../web/layout-fields.mjs');const l=(text,x,y,w=200)=>({text,box:[x,y,x+w,y+16],source:'ocr'});
 const result=extractScannedFields({page:1,text:'',lines:[l('C0UNTY:',40,40,100),l('DE KALB',200,40),l('PLA1NTIFF:',40,90,130),l('Fictional Company',220,90),l('REC1PIENT:',40,140,130),l('M0rgan Fictional',220,140),l('Serv1ce Addre5s:',40,190,170),l('123 Examp1e Lane',250,190)]});assert.equal(result.suggested.county,'DE KALB');assert.equal(result.suggested.plaintiff,'Fictional Company');assert.equal(result.suggested.party,'M0rgan Fictional');assert.equal(result.suggested.address,'123 Examp1e Lane');
});
