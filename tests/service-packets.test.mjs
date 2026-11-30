import test from 'node:test';
import assert from 'node:assert/strict';
import {extractScannedFields} from '../web/layout-fields.mjs';
import {recognizedRows,combineSingleRows,inferredReviewMode,importReviewedJob,restoreReviewedRows} from '../web/native-review.mjs';
import {emptyData} from '../web/model.mjs';
const line=(text,x,y,width=220,height=14)=>({text,box:[x,y,x+width,y+height],source:'pdf-text'});
const primary='55-DR-2020-001234.02',old='55-DR-2020-001234.01';
const combined='Morgan Fictional, 123 Example Lane, Demo Town, TN 11111';
function summons(page=3,number=primary){const lines=[
 line('State of Alabama',40,20),line('SUMMONS',420,30),line('Court Case Number',750,20),line(number,750,45),
 line('IN THE CIRCUIT COURT OF FICTIONAL COUNTY, ALABAMA',80,70,800),
 line('Morgan Fictional VS Alex Example',270,92,470),line('NOTICE TO:',80,116,95),
 line(combined,184,118,470,10),line('(Name and Address of Defendant)',450,133,300,10),
 line('ATTORNEY FOR PLAINTIFF',80,220,300),line('Counsel Fictional',80,242),line('999 Counsel Road',300,260),
 line('11/18/2026',180,440),line('(Date)',198,455),
 ];return {page,text:lines.map(row=>row.text).join('\n'),lines};}
function packet(){return {id:'fictional-job',documentId:'fictional-doc',pages:[
 {page:1,text:'NOTICE TO FILER\nIN THE COURT OF FICTIONAL COUNTY, ALABAMA\n'+primary+'\nThe summons and complaint should be served.\nTo: Counsel Fictional\n888 Clerk Road'},
 {page:2,text:'AlaFile E-Notice\nTo: Morgan Fictional\n123 Example Lane\nDemo Town, TN 11111'},summons(),
 {page:4,text:'IN THE CIRCUIT COURT OF FICTIONAL COUNTY, ALABAMA\nCase No.: '+old+'\nElectronically filed '+primary+'\nPreviously filed 55-DR-2020-001234.00\nRespondent\nVERIFIED PETITION TO TERMINATE SUPPORT'},
 {page:5,text:'Supporting pleading'}, {page:6,text:'Verification'},summons(7)]};}
test('summons service block overrides caption defendant and keeps caption separately',()=>{
 const r=extractScannedFields(summons());assert.equal(r.suggested.party,'Morgan Fictional');assert.equal(r.suggested.servedUpon,'Morgan Fictional');
 assert.equal(r.suggested.address,'123 Example Lane, Demo Town, TN 11111');assert.equal(r.suggested.caseNumber,primary);
 assert.equal(r.suggested.captionDefendant,'Alex Example');assert.equal(r.suggested.captionPlaintiff,'Morgan Fictional');
 assert.equal(r.suggested.court,'CIRCUIT COURT');assert.equal(r.suggested.county,'FICTIONAL');assert.equal(r.suggested.state,'ALABAMA');
 assert.equal(r.suggested.courtDate,undefined);assert.equal(r.suggested.deadline,undefined);assert.equal(r.suggested.assignedOn,undefined);
 assert.deepEqual(r.conflicts,[]);assert.equal(r.evidence.party.page,3);
});
test('centered parenthetical name/address label alone matches the filled line above',()=>{
 const p=summons();p.lines=p.lines.filter(row=>row.text!=='NOTICE TO:');p.text=p.lines.map(row=>row.text).join('\n');
 assert.equal(extractScannedFields(p).suggested.party,'Morgan Fictional');
});
test('handles joined notice label/value and stacked recipient address',()=>{
 const joined=summons();joined.lines=joined.lines.filter(row=>row.text!==combined).map(row=>row.text==='NOTICE TO:'?{...row,text:'NOTICE TO: '+combined,box:[80,116,900,130]}:row);joined.text=joined.lines.map(row=>row.text).join('\n');
 assert.equal(extractScannedFields(joined).suggested.party,'Morgan Fictional');
 const stacked=summons();stacked.lines=stacked.lines.filter(row=>!row.text.includes('Name and Address')).flatMap(row=>row.text===combined?[line('Morgan Fictional',184,118),line('123 Example Lane',184,140),line('Demo Town, TN 11111',184,160)]:[row]);stacked.text=stacked.lines.map(row=>row.text).join('\n');
 assert.equal(extractScannedFields(stacked).suggested.address,'123 Example Lane, Demo Town, TN 11111');
});
test('text-only saved summons can use a single explicit combined service block',()=>{
 const p=summons();delete p.lines;assert.equal(extractScannedFields(p).suggested.party,'Morgan Fictional');
});
test('supporting filing suffixes do not turn one summons packet into a batch',()=>{
 const job=packet(),rows=recognizedRows(job);assert.equal(inferredReviewMode(rows),'single');const combined=combineSingleRows(rows),first=combined[0];
 for(const [key,value]of Object.entries({caseNumber:primary,party:'Morgan Fictional',captionDefendant:'Alex Example',court:'CIRCUIT COURT',documentType:'SUMMONS'}))assert.equal(first[key],value);
 assert.equal(first.evidence.party.page,7);assert.equal(first.caseReferences.length,3);assert.deepEqual(first.conflicts,[]);
 const data=emptyData();data.clients.push({id:'fictional'});importReviewedJob(data,job,{mode:'single',clientId:'fictional',rows:combined},'2026-11-30T00:00:00Z');
 assert.equal(data.cases.length,1);assert.equal(data.cases[0].captionDefendant,'Alex Example');assert.equal(data.cases[0].servedUpon,'Morgan Fictional');assert.equal(data.cases[0].caseNumber,primary);assert.equal(data.cases[0].documents[0].pages.length,7);assert.equal(data.cases[0].caseReferences.length,3);
});
test('two primary summons suffixes and unrelated supporting cases cannot be silently merged',()=>{
 for(const job of [{pages:[summons(1),summons(2,old)]},{pages:[summons(1),{page:2,text:'Case: 55-DR-2020-009999.01'}]}]){
  const rows=recognizedRows(job);assert.equal(inferredReviewMode(rows),'batch');const data=emptyData();data.clients.push({id:'fictional'});
  assert.throws(()=>importReviewedJob(data,job,{mode:'single',clientId:'fictional',rows:combineSingleRows(rows)},'2026-11-30T00:00:00Z'),/different case numbers/);
 }
});
test('filer notice and caption alone never become an explicit service recipient',()=>{
 const p=summons();p.lines=p.lines.filter(row=>row.text!==combined);p.text=p.lines.map(row=>row.text).join('\n');
 assert.equal(extractScannedFields(p).suggested.party,undefined);
 const notice={page:1,text:'NOTICE TO FILER\nNOTICE TO: Counsel Fictional, 999 Counsel Road\nPlease deliver the summons.'};assert.equal(extractScannedFields(notice).suggested.party,undefined);
});
test('reopening saved review refreshes automatic mistakes and preserves deliberate edits',()=>{
 const fresh=recognizedRows(packet()),saved=fresh.map(row=>({...row,party:'Old automatic mistake',editedFields:[]}));
 saved[0].court='Corrected Fictional Court';saved[0].editedFields=['court'];
 const rows=combineSingleRows(restoreReviewedRows(fresh,saved));assert.equal(rows[0].party,'Morgan Fictional');assert.equal(rows[0].court,'Corrected Fictional Court');
});
test('merged OCR header cells still identify the positioned summons title and court jurisdiction',()=>{
 const p=summons();p.text=p.text.replace('State of Alabama\nSUMMONS\nCourt Case Number','Btate of Alabama SUMMONS Court Case Number').replace('FICTIONAL COUNTY, ALABAMA','FICTIONAL COUNTY, ALABAMA COUNTY, ALABAMA');
 p.lines=p.lines.filter(node=>!['State of Alabama','SUMMONS','Court Case Number'].includes(node.text));
 p.lines.push({text:'Btate of Alabama SUMMONS Court Case Number',box:[40,20,950,43],source:'ocr',words:[{text:'Btate of Alabama',box:[40,20,200,35]},{text:'SUMMONS',box:[420,20,600,43]},{text:'Court Case Number',box:[750,20,950,43]}]});
 const result=extractScannedFields(p);assert.equal(result.suggested.party,'Morgan Fictional');assert.equal(result.suggested.state,'ALABAMA');assert.equal(result.serviceInstrument,'SUMMONS');
});
test('Court Case Number is recognized even without geometry or a summons title',()=>{
 const result=extractScannedFields({page:1,text:'Court Case Number: 26-CIV-001'});assert.equal(result.suggested.caseNumber,'26-CIV-001');
});
test('partially positioned PDF text still recovers its unambiguous filled service line',()=>{
 const p=summons();p.lines=p.lines.filter(row=>row.box[1]<70);const result=extractScannedFields(p);
 assert.equal(result.suggested.party,'Morgan Fictional');assert.equal(result.suggested.address,'123 Example Lane, Demo Town, TN 11111');assert.equal(result.suggested.captionDefendant,'Alex Example');
});
test('duplicate embedded and OCR copies do not make incomplete service text ambiguous',()=>{
 const p=summons();p.embeddedText=p.text;p.lines=p.lines.slice(0,1);const r=extractScannedFields(p);assert.equal(r.suggested.party,'Morgan Fictional');
 const extra='\nAnother Fictional, 999 Other Street, Demo Town, TN 11111';const ocrAmbiguity={...p,text:p.text+extra};assert.equal(extractScannedFields(ocrAmbiguity).suggested.party,'Morgan Fictional');
 const ambiguous={...p,embeddedText:p.embeddedText+extra,text:p.text+extra};assert.equal(extractScannedFields(ambiguous).suggested.party,undefined);
});
test('fragmented PDF word runs reconstruct service name and address without merging columns',()=>{
 const p=summons();p.lines=p.lines.flatMap(node=>{const words=node.text.split(' '),step=(node.box[2]-node.box[0])/words.length;return words.map((text,i)=>({...node,text,box:[node.box[0]+i*step,node.box[1],node.box[0]+(i+1)*step-2,node.box[3]]}));});
 const r=extractScannedFields(p);assert.equal(r.suggested.party,'Morgan Fictional');assert.equal(r.suggested.address,'123 Example Lane, Demo Town, TN 11111');
});
test('partially positioned scans recover an explicitly labeled stacked service block',()=>{
 const p=summons();p.text=p.text.replace(combined,'Morgan Fictional\n123 Example Lane\nDemo Town, TN 11111');p.lines=p.lines.filter(row=>row.box[1]<70);
 const r=extractScannedFields(p);assert.equal(r.suggested.party,'Morgan Fictional');assert.equal(r.suggested.address,'123 Example Lane, Demo Town, TN 11111');
});
test('old text-only scans with missing service fields refresh once without discarding deliberate edits',async()=>{
 const {needsOcrRefresh}=await import('../web/native-review.mjs');
 const rows=recognizedRows({pages:[{page:1,engine:'pdf-text',text:'SUMMONS\nCourt Case Number: 55-DR-2020-001234.02'}]});assert.equal(needsOcrRefresh(rows),true);
 assert.equal(needsOcrRefresh(rows.map(row=>({...row,engine:'ocr+pdf-text'}))),false);assert.equal(needsOcrRefresh(rows.map(row=>({...row,editedFields:['party']}))),false);
});
test('service instruction prose containing numbers is never treated as another name/address pair',()=>{
 const p=summons();p.lines=p.lines.filter(row=>row.box[1]<70);p.text+='\nat least 19 years of age, not a party to this proceeding\nDefendant\nthis action upon the above-named';
 const result=extractScannedFields(p);assert.equal(result.suggested.party,'Morgan Fictional');assert.equal(result.suggested.address,'123 Example Lane, Demo Town, TN 11111');
});
test('embedded service text wins over OCR spelling substitutions on the same filled line',()=>{
 const p=summons();p.embeddedText=p.text;p.embeddedLines=p.lines;p.lines=p.lines.map(node=>({...node,text:node.text.replace('Morgan Fictional, 123 Example Lane','M0rgan Fictlonal, 123 Examp1e Lane'),source:'ocr'}));p.text=p.lines.map(row=>row.text).join('\n');
 const r=extractScannedFields(p);assert.equal(r.suggested.party,'Morgan Fictional');assert.equal(r.suggested.address,'123 Example Lane, Demo Town, TN 11111');assert(!r.conflicts.includes('address'));
});
