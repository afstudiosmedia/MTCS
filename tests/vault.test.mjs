import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {emptyData} from '../web/model.mjs';
import {encryptData,decryptData,isVault} from '../web/vault.mjs';

// Node 22 already provides WebCrypto.
if (!globalThis.crypto?.subtle) Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });
globalThis.btoa = str => Buffer.from(str,'binary').toString('base64');
globalThis.atob = str => Buffer.from(str,'base64').toString('binary');

test('encrypted vault never persists the case number in plaintext', async()=>{
 const db=emptyData();db.cases.push({id:'sensitive',caseNumber:'PRIVATE-CASE-NUMBER',attempts:[]});
 const blob=await encryptData(db,'correct horse battery');
 assert.equal(isVault(blob),true);assert.equal(blob.includes('PRIVATE-CASE-NUMBER'),false);
 assert.deepEqual(await decryptData(blob,'correct horse battery'),db);
 await assert.rejects(decryptData(blob,'incorrect passphrase'),/Incorrect/);
});
test('encryption chooses a fresh nonce for each save',async()=>{
 const data=emptyData();const a=JSON.parse(await encryptData(data,'correct horse battery'));const b=JSON.parse(await encryptData(data,'correct horse battery'));
 assert.notEqual(a.iv,b.iv);assert.notEqual(a.ciphertext,b.ciphertext);
});
