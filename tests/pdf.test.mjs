import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { processPdf } from '../tools/pdf.mjs';
import { recognizePage, reconcilePages } from '../web/detainers.mjs';
import { confirmDetainerReview, stageDetainerPdf } from '../web/pdf-review.mjs';

const caseNumber=i=>'FICT-'+String(i+1).padStart(3,'0');
const label=(i,side)=>'Case Number: '+caseNumber(i)+' Page '+side+' of 2';
const pages=Array.from({length:100},(_,i)=>label(Math.floor(i/2),i%2+1));

function fictionalPdf(text){
  const objects=['<</Type /Catalog /Pages 2 0 R>>','', '<</Type /Font /Subtype /Type1 /BaseFont /Helvetica>>'];
  const children=[];
  for(const line of text){
    const id=objects.length+1;
    children.push(id+' 0 R');
    const contents='BT /F1 12 Tf 22 700 Td ('+line+') Tj ET';
    objects.push('<</Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources <</Font <</F1 3 0 R>>>> /Contents '+(id+1)+' 0 R>>');
    objects.push('<</Length '+contents.length+'>>\nstream\n'+contents+'\nendstream');
  }
  objects[1]='<</Type /Pages /Count '+children.length+' /Kids ['+children.join(' ')+']>>';
  let body='%PDF-1.4\n';
  const offsets=['0000000000 65535 f \n'];
  for(const [index,object] of objects.entries()){
    offsets.push(String(body.length).padStart(10,'0')+' 00000 n \n');
    body+=(index+1)+' 0 obj\n'+object+'\nendobj\n';
  }
  return Buffer.from(body+'xref\n0 '+offsets.length+'\n'+offsets.join('')+'trailer\n<</Size '+offsets.length+' /Root 1 0 R>>\nstartxref\n'+body.length+'\n%%EOF\n');
}

test('100 fictional PDF pages produce 50 reviewed cases and a two-page print packet', {skip: !process.env.MTCS_PYTHON}, async () => {
  const original=fictionalPdf(pages);
  const result=JSON.parse(await processPdf(original));
  assert.equal(result.sha256,createHash('sha256').update(original).digest('hex'));
  assert.deepEqual(Buffer.from(result.original,'base64'),original);
  const reviewed=result.pages.map(recognizePage);
  const data={batches:[{id:'batch',clientId:'client',expected:50}],cases:[]};
  stageDetainerPdf(data,'batch',{...result,pages:reviewed});
  assert.equal(data.cases.length,0);
  assert.deepEqual(reconcilePages(reviewed,50).issues,[]);
  confirmDetainerReview(data,'batch',reviewed,'2026-11-01T12:00:00Z');
  assert.equal(data.cases.length,50);
  assert.deepEqual(data.cases[49].packetPages,[99,100]);
  const packet=await processPdf(original,data.cases[49].packetPages);
  const inspected=JSON.parse(await processPdf(packet));
  assert.deepEqual(inspected.pages.map(row=>row.text),pages.slice(-2));
});

test('reconciliation flags missing, extra, duplicate, and out-of-order pages', {skip: !process.env.MTCS_PYTHON}, async () => {
  const text=[pages[3],pages[2],...pages.slice(4),pages[2],pages[4],'Extra unidentified page','Another unassigned page','Last unassigned page'];
  const result=JSON.parse(await processPdf(fictionalPdf(text)));
  const reviewed=result.pages.map(recognizePage);
  const kinds=new Set(reconcilePages(reviewed,50).issues.map(issue=>issue.kind));
  assert(kinds.has('duplicate-page'));
  assert(kinds.has('duplicate-side'));
  assert(kinds.has('unassigned-page'));
  assert(kinds.has('extra-pages'));
  const ordered=[pages[1],pages[0],...pages.slice(2,-1)];
  const missing=JSON.parse(await processPdf(fictionalPdf(ordered)));
  const remaining=reconcilePages(missing.pages.map(recognizePage),50).issues.map(issue=>issue.kind);
  assert(remaining.includes('missing-pages'));
  assert(remaining.includes('missing-side'));
  assert(remaining.includes('out-of-order'));
});
