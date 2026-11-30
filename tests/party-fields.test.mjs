import test from 'node:test';
import assert from 'node:assert/strict';
import {extractCaseFields} from '../web/intake.mjs';
import {recognizePage} from '../web/detainers.mjs';
import {recognizedRows,importReviewedJob,fillMissingRecognizedFields} from '../web/native-review.mjs';
import {emptyData} from '../web/model.mjs';

const party='Jordan Example';
const street='123 Fictional Lane';
const city='Demo Town, TN 11111';
const address=`${street}, ${city}`;
const fixtures=[
  ['standalone respondent label',`Respondent\n${party}\n${street}\n${city}`],
  ['plural defendant name label',`Defendant(s) Name\n${party}\nAddress\n${street}\n${city}`],
  ['combined name and address heading',`Name and Address of Defendant:\n${party}\n${street}\n${city}`],
  ['combined inline name and address',`Defendant Name and Address: ${party}, ${street}\n${city}`],
  ['respondent address after generic address label',`Respondent Name: ${party}\nAddress: ${street}\n${city}`],
  ['role slash and equals separators',`Defendant / Respondent = ${party}\nDefendant / Respondent Address = ${street}\n${city}`],
  ['separated dash labels',`Name of Respondent - ${party}\nService Address - ${street}\n${city}`],
  ['OCR fullwidth colon',`Respondent：${party}\nRespondent Address：${street}\n${city}`],
  ['caption name followed by role',`${party}, Defendant\n${street}\n${city}`],
  ['caption role on next line',`Fictional Company\nPlaintiff\nvs.\n${party}\nDefendant\n${street}\n${city}`],
  ['information block with generic name',`Respondent Information\nName: ${party}\nAddress: ${street}\n${city}`],
  ['same-line plaintiff and defendant',`Plaintiff: Fictional Company    Defendant: ${party}\nAddress: ${street}\n${city}`],
  ['same-line defendant and address',`Defendant: ${party} Address: ${street}\n${city}`],
  ['lost OCR colon on the same line',`Defendant ${party}\nService Address ${street}\n${city}`],
  ['parenthesized name-address heading',`Defendant(s) (Name and Address)\n${party}\n${street}\n${city}`],
  ['parenthesized caption role',`${party} (Respondent)\n${street}\n${city}`],
];
for(const [layout,text]of fixtures)test(`OCR populates name and address from ${layout}`,()=>{
  const fields=extractCaseFields(text);assert.deepEqual(fields.conflicts,[]);
  assert.equal(fields.suggested.party,party);assert.equal(fields.suggested.address,address);
});
test('apartment and separate ZIP lines are retained without swallowing hearing dates',()=>{
 const result=extractCaseFields(`Respondent\n${party}\n${street}\nApt 4B\nDemo Town, TN\n11111\nCourt Date: 12/31/2026`);
 assert.equal(result.suggested.address,`${street}, Apt 4B, Demo Town, TN, 11111`);
 assert.equal(result.suggested.courtDate,'2026-12-31');
});
test('PO boxes and short surnames are not discarded',()=>{
 const result=extractCaseFields('Defendant\nJamie Li\nP.O. Box 99\nDemo Town, TN 11111');
 assert.equal(result.suggested.party,'Jamie Li');assert.equal(result.suggested.address,'P.O. Box 99, Demo Town, TN 11111');
});
test('plaintiff, attorney and courthouse addresses cannot become service addresses',()=>{
 for(const heading of ['Plaintiff','Attorney for Plaintiff','Court Clerk']){
  const fields=extractCaseFields(`Respondent: ${party}\n${heading}\nName: Fictional Office\nAddress: 999 Other Street\nDemo Town, TN 11111`);
  assert.equal(fields.suggested.party,party);assert.equal(fields.suggested.address,undefined);
 }
 const lone=extractCaseFields(`Fictional Court\nAddress: 999 Other Street\n${city}`);
 assert.equal(lone.suggested.party,undefined);assert.equal(lone.suggested.address,undefined);
});
test('blank fields and procedural references do not invent a recipient',()=>{
 for(const text of ['Defendant: ______\nAddress: ______','Defendant must appear in court','Respondent is required to respond','Name of Defendant: Court Date: 12/31/2026']){
  const fields=extractCaseFields(text);assert.equal(fields.suggested.party,undefined);assert.equal(fields.suggested.address,undefined);
 }
});
test('different recipients or service addresses stay blank with conflicts for review',()=>{
 const result=extractCaseFields(`Defendant: ${party}\nDefendant: Avery Fictional\nService Address: ${street}\nService Address: 456 Other Road`);
 assert.equal(result.suggested.party,undefined);assert.equal(result.suggested.address,undefined);
 assert.deepEqual(result.conflicts,['party','address']);
});
test('native scan and PDF batch paths both use the improved field extraction',()=>{
 const text=`Case: FICT-301\nDetainer warrant\n${fixtures[2][1]}`;
 for(const row of [recognizePage({page:1,text}),recognizedRows({pages:[{page:1,text}]})[0]]){
  assert.equal(row.party,party);assert.equal(row.address,address);assert.equal(row.caseNumber,'FICT-301');
 }
 const data=emptyData();data.clients.push({id:'fictional',name:'Fictional Office'});
 const job={id:'fictional-job',documentId:'fictional-doc',filename:'fictional.pdf',pages:[{page:1,text}]};
 importReviewedJob(data,job,{clientId:'fictional',mode:'single',rows:recognizedRows(job)},'2026-11-30T12:00:00Z');
 assert.equal(data.cases[0].party,party);assert.equal(data.cases[0].address,address);
});
test('re-detection fills only missing values and preserves saved corrections and exclusions',()=>{
 const job={pages:[{page:1,text:`Respondent: ${party}\nService Address: ${street}\n${city}`} ]};
 const rows=[{page:1,party:'Corrected Fictional Name',address:'',ignored:true,side:'front'}];
 const result=fillMissingRecognizedFields(rows,job,['party','address']);
 assert.equal(result[0].party,'Corrected Fictional Name');assert.equal(result[0].address,address);assert.equal(result[0].ignored,true);assert.equal(result[0].side,'front');assert.equal(rows[0].address,'');
 job.pages[0].text+= '\nService Address: 456 Other Road';
 assert.equal(fillMissingRecognizedFields(rows,job,['address'])[0].address,'');
});
