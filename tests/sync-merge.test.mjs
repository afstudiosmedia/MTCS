import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyData} from '../web/model.mjs';
import {mergeVault,sharedVault,localVault,sameVault} from '../web/sync-merge.mjs';
import {synchronizeSnapshot} from '../web/sync-client.mjs';
import {encryptData,decryptData} from '../web/vault.mjs';
import {revision} from '../desktop/pc-store.mjs';
const clone=structuredClone,phrase='Fictional shared vault phrase';
const base=()=>({...emptyData(),clients:[{id:'client',name:'Fictional Law Office'}],cases:[{id:'case',clientId:'client',caseNumber:'FICT-001',party:'Fictional Recipient',address:'1 Fictional Lane',status:'Attempted',returnSubmitted:false,attempts:[{id:'attempt',when:'2026-12-01T10:00:00Z',outcome:'No answer',notes:'Original observation',reported:false}]}]});
function memoryTransport(value){let encrypted=value,failedAck=false;return {read:async()=>({encrypted,revision:revision(encrypted)}),write:async(next,expected)=>{if(expected!==revision(encrypted)){const error=new Error('Conflict');error.status=409;throw error;}encrypted=next;if(failedAck){failedAck=false;throw new Error('Connection lost after commit');}return {revision:revision(encrypted)};},loseNextAck:()=>failedAck=true,value:()=>encrypted};}
test('offline independent fields and new attempts combine without record duplication',()=>{
 const b=base(),phone=clone(b),pc=clone(b);phone.cases[0].address='2 Updated Lane';pc.clients[0].name='Updated Fictional Office';phone.cases[0].attempts.push({id:'phone',when:'2026-12-02T10:00:00Z',outcome:'Unsuccessful Attempt'});pc.cases[0].attempts.push({id:'pc',when:'2026-12-03T10:00:00Z',outcome:'Posted'});
 const result=mergeVault(b,phone,pc);assert.deepEqual(result.conflicts,[]);assert.equal(result.value.cases[0].address,'2 Updated Lane');assert.equal(result.value.clients[0].name,'Updated Fictional Office');assert.deepEqual(result.value.cases[0].attempts.map(a=>a.id),['attempt','phone','pc']);assert.equal(result.value.cases[0].status,'Served');
 assert.deepEqual(mergeVault(result.value,result.value,result.value).value,result.value);
});
test('same-field edits require an explicit choice and delete-versus-edit never wins silently',()=>{
 const b=base(),local=clone(b),pc=clone(b);local.cases[0].address='Phone address';pc.cases[0].address='PC address';let merged=mergeVault(b,local,pc);assert.equal(merged.conflicts[0].path,'/cases/case/address');assert.equal(mergeVault(b,local,pc,{'/cases/case/address':'pc'}).value.cases[0].address,'PC address');
 local.cases=[];merged=mergeVault(b,local,pc);assert.equal(merged.conflicts[0].localDeleted,true);assert.equal(mergeVault(b,local,pc,{'/cases/case':'local'}).value.cases.length,0);
 assert.equal(mergeVault(b,{...b,cases:[]},b).value.cases.length,0);
});
test('newly combined histories reopen submitted returns and invalidate old affidavit drafts',()=>{
 const b=base(),phone=clone(b),pc=clone(b);pc.cases[0].returnSubmitted=true;pc.cases[0].closedAt='2026-12-01';pc.cases[0].returnDrafts=[{id:'draft',stale:false}];phone.cases[0].attempts.push({id:'new',when:'2026-12-02T10:00:00Z',outcome:'Posted'});
 const result=mergeVault(b,phone,pc).value.cases[0];assert.equal(result.returnSubmitted,false);assert.equal(result.closedAt,null);assert.equal(result.returnDrafts[0].stale,true);
});
test('device-local import jobs never propagate or get replaced by another device',()=>{
 const local={...base(),nativeImports:[{id:'local-job'}],nativeDocumentKey:'local-key',pendingDocumentDeletes:[{id:'local-delete'}]};const remote={...base(),nativeImports:[{id:'remote-job'}],nativeDocumentKey:'remote-key'};const result=mergeVault(base(),local,remote).value;assert(!('nativeImports'in result));assert.deepEqual(localVault(result,local).nativeImports,local.nativeImports);assert.equal(localVault(result,local).nativeDocumentKey,'local-key');assert(!('nativeDocumentKey'in result));assert(!('pendingDocumentDeletes'in sharedVault(local)));
});
test('failed acknowledgement followed by restart does not duplicate or drop offline attempts',async()=>{
 const b=base(),local=clone(b);local.cases[0].attempts.push({id:'offline',when:'2026-12-02T10:00:00Z',outcome:'Unsuccessful Attempt'});const transport=memoryTransport(await encryptData(b,phrase));transport.loseNextAck();await assert.rejects(synchronizeSnapshot({base:b,local,transport,passphrase:phrase}),/lost after/);
 const result=await synchronizeSnapshot({base:b,local,transport,passphrase:phrase});assert.equal(result.conflicts.length,0);assert.equal(result.value.cases[0].attempts.filter(a=>a.id==='offline').length,1);assert.equal((await decryptData(transport.value(),phrase)).cases[0].attempts.length,2);
});
test('remote changes after conflict review must be reviewed again',async()=>{
 const b=base(),local=clone(b),pc=clone(b);local.cases[0].address='Phone';pc.cases[0].address='PC';const transport=memoryTransport(await encryptData(pc,phrase));const first=await synchronizeSnapshot({base:b,local,transport,passphrase:phrase});assert.equal(first.conflicts.length,1);
 pc.cases[0].address='New PC value';await transport.write(await encryptData(pc,phrase),revision(transport.value()));const next=await synchronizeSnapshot({base:b,local,transport,passphrase:phrase,resolutions:{'/cases/case/address':'local'},reviewedRevision:first.revision});assert.equal(next.conflicts.length,1);assert.equal(next.conflicts[0].pc,'New PC value');
});
test('locked or changed local snapshot prevents uploading; wrong shared phrase never overwrites PC',async()=>{
 const b=base(),local=clone(b);local.cases[0].notes='Offline notes';const original=await encryptData(b,phrase),transport=memoryTransport(original);
 await assert.rejects(synchronizeSnapshot({base:b,local,transport,passphrase:phrase,canCommit:()=>false}),/paused/);assert.equal(transport.value(),original);
 await assert.rejects(synchronizeSnapshot({base:b,local,transport,passphrase:'Wrong shared phrase'}),/passphrase/);assert.equal(transport.value(),original);assert.equal(local.cases[0].notes,'Offline notes');
});
test('updatedAt alone does not trigger data changes',()=>{const one=base(),two=clone(one);two.updatedAt='2099-01-01';assert.equal(sameVault(one,two),true);});
