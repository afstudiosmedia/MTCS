import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {extractScannedFields} from '../web/layout-fields.mjs';
const directory=process.argv[2];
if(!directory)throw Error('Supply the generated fixture result directory.');
for(const fixture of ['raster','vector','form']){
 const page=JSON.parse(await readFile(join(directory,fixture+'.json'),'utf8')),result=extractScannedFields(page);
 assert.equal(result.suggested.caseNumber,'26-LAYOUT-001',fixture+' case');
 assert.equal(result.suggested.party,'Jordan Example',fixture+' party');
 assert.equal(result.suggested.address,'123 Fictional Lane, Apt 4B, Demo Town, TN 11111',fixture+' address');
 assert.equal(result.suggested.courtDate,'2026-12-31',fixture+' hearing');
 assert.equal(result.suggested.court?.toUpperCase(),'GENERAL SESSIONS COURT',fixture+' court');
 assert.equal(result.suggested.county?.toUpperCase(),'FICTIONAL',fixture+' county');
 assert.equal(result.suggested.state?.toUpperCase(),'TENNESSEE',fixture+' state');
 console.log(`PASS ${fixture}: case, correct respondent, full address, and hearing date extracted (${page.testEngine||page.engine}).`);
}
