import test from 'node:test';
import assert from 'node:assert/strict';
import { extractCaseFields } from '../web/intake.mjs';
import { processPdf } from '../tools/pdf.mjs';

test('case intake recognizes explicit labels and a court caption',()=>{
  const fields=extractCaseFields('IN THE GENERAL SESSIONS COURT OF EXAMPLE COUNTY\nSTATE OF TENNESSEE\nCase No.: 26-CV-1001\nPlaintiff / Petitioner: Demo Company    Defendant / Respondent: Demo Recipient\nRespondent Address: 123 Example Street\nDemo Town, TN 11111\nHearing Date: 12/31/2026');
  assert.deepEqual(fields.conflicts,[]);
  assert.equal(fields.suggested.court,'GENERAL SESSIONS COURT');
  assert.equal(fields.suggested.county,'EXAMPLE');
  assert.equal(fields.suggested.state,'TENNESSEE');
  assert.equal(fields.suggested.caseNumber,'26-CV-1001');
  assert.equal(fields.suggested.party,'Demo Recipient');
  assert.equal(fields.suggested.address,'123 Example Street, Demo Town, TN 11111');
  assert.equal(fields.suggested.courtDate,'2026-12-31');
});

test('case intake leaves contradictory case details and impossible dates for review',()=>{
  const result=extractCaseFields('Case: 26-CV-1001\nCase: 26-CV-1002\nCourt Date: 2/30/2027\nState: ______\nRespondent: Example Person');
  assert.deepEqual(result,{suggested:{party:'Example Person'},conflicts:['caseNumber']});
});

test('local email reader decodes MIME and offers case details',{skip:!process.env.MTCS_PYTHON},async()=>{
  const body=Buffer.from('Case: FICT-909\r\nRespondent: Example Person','utf8').toString('base64');
  const email=Buffer.from('MIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n'+body);
  const result=JSON.parse(await processPdf(email,null,'email'));
  assert.equal(extractCaseFields(result.text).suggested.caseNumber,'FICT-909');
});
