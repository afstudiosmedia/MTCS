import test from 'node:test';
import assert from 'node:assert/strict';
import {SUCCESSFUL_OUTCOMES,UNSUCCESSFUL_OUTCOMES,LEGACY_OUTCOMES,attemptCaseStatus,needsReturn,validateData,emptyData} from '../web/model.mjs';
import {attemptDetails,applyNotePreset,notePresetFor,ATTEMPT_NOTE_PRESETS} from '../web/attempts.mjs';
import {affidavitTitle} from '../web/affidavit.mjs';
import {reviseAttempt,removeAttempt} from '../web/records.mjs';
import {encryptData,decryptData} from '../web/vault.mjs';
const item={caseNumber:'FICT-RESULTS',party:'Fictional Recipient',address:'100 Example Lane'};
const attempt=(outcome,id='one',when='2026-12-01T12:00:00Z')=>({id,when,...attemptDetails(item,{outcome,recipient:'Fictional Recipient',relationship:'Authorized household member',attemptAddress:item.address})});
test('screenshot success results retain labels through status, returns, affidavit and encrypted reload',async()=>{
 const data=emptyData();
 for(const outcome of SUCCESSFUL_OUTCOMES){
  const recorded=attempt(outcome);const record={...item,id:outcome,attempts:[recorded],status:attemptCaseStatus([recorded])};
  assert.equal(recorded.outcome,outcome);assert.equal(record.status,'Served');assert.equal(needsReturn(record),true);assert.equal(affidavitTitle(recorded),'Affidavit of Service');data.cases.push(record);
 }
 const decrypted=validateData(await decryptData(await encryptData(data,'Fictional testing password'),'Fictional testing password'));
 assert.deepEqual(decrypted.cases.map(c=>c.attempts[0].outcome),SUCCESSFUL_OUTCOMES);
});
test('unsuccessful results avoid default recipient contact and distinguish attempted from final non-service',()=>{
 for(const outcome of UNSUCCESSFUL_OUTCOMES){const a=attempt(outcome);assert.equal(a.recipient,'');assert.equal(affidavitTitle(a),'Affidavit of Attempted Service');assert.equal(attemptCaseStatus([a]),outcome==='Unsuccessful Attempt'?'Attempted':'Unable');}
 for(const outcome of LEGACY_OUTCOMES)assert.equal(attempt(outcome).outcome,outcome);
});
test('substitute results require actual substitute and capacity; mail never invents certification',()=>{
 for(const outcome of SUCCESSFUL_OUTCOMES.filter(value=>value.startsWith('Substitute'))){
  assert.throws(()=>attemptDetails(item,{outcome}),/substitute recipient/);
  assert.throws(()=>attemptDetails(item,{outcome,recipient:'Fictional Substitute'}),/relationship/);
 }
 assert.equal(attempt('Mail').serviceMethod,'');
 assert.throws(()=>attemptDetails(item,{outcome:'Posted',serviceMethod:'personal',recipient:item.party}),/does not match/);
});
test('editing and deleting new results recalculate status and reopen return drafts',()=>{
 const c={...item,attempts:[attempt('Unsuccessful Attempt'),attempt('Posted','two','2026-12-02T12:00:00Z')],status:'Served',returnSubmitted:true,returnDrafts:[{stale:false}]};
 reviseAttempt(c,'two',attempt('Non-Service','two','2026-12-02T12:00:00Z'));assert.equal(c.status,'Unable');assert.equal(c.returnSubmitted,false);assert.equal(c.returnDrafts[0].stale,true);
 removeAttempt(c,'two');assert.equal(c.status,'Attempted');
 reviseAttempt(c,'one',attempt('Personal/Individual'));assert.equal(c.status,'Served');
});
test('switching and clearing presets retains custom observations and supports edit reload',()=>{
 const custom='Fictional observation: blue door.\nSecond detail.';
 let notes=custom,previous='';
 for(const preset of ATTEMPT_NOTE_PRESETS){notes=applyNotePreset(notes,previous,preset);assert.equal(notes,preset+'\n'+custom);assert.equal(notePresetFor(notes),preset);previous=preset;}
 assert.equal(applyNotePreset(notes,previous,''),custom);assert.equal(applyNotePreset(previous,previous,''),'');
 const edited='Owner edited the whole observation.';assert.equal(applyNotePreset(edited,previous,ATTEMPT_NOTE_PRESETS[0]),ATTEMPT_NOTE_PRESETS[0]+'\n'+edited);
});
