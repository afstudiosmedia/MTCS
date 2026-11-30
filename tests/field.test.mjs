import test from 'node:test';
import assert from 'node:assert/strict';
import { duplicateCase, emptyData, isClosed, stats, openActions, reportingState, updateReporting, parseAttemptTime, daysUntil } from '../web/model.mjs';
import { encryptData, decryptData } from '../web/vault.mjs';

test('two ServeManager and two PST accounts keep independent case and reporting records', () => {
  const data=emptyData();
  data.clients=['ServeManager','ServeManager','PST','PST'].map((system,i)=>({id:String(i),name:'Fictional practice',system,account:'Test '+i}));
  for(const client of data.clients){
    assert.equal(duplicateCase(data,client.id,'FICT-01'),false);
    const attempt={reported:false};
    data.cases.push({id:'case-'+client.id,clientId:client.id,caseNumber:'FICT-01',status:'Attempted',attempts:[attempt],closedAt:null});
    assert.equal(duplicateCase(data,client.id,'fict-01'),true);
  }
  const attempt=data.cases[1].attempts[0];
  updateReporting(attempt,'entered','2026-11-26T10:00:00Z');
  assert.equal(reportingState(attempt),'Entered; unconfirmed');
  assert.equal(stats(data).unreported,4);
  updateReporting(attempt,'confirmed','2026-11-26T12:00:00Z');
  assert.equal(reportingState(attempt),'Confirmed');
  assert.equal(stats(data).unreported,3);
  assert.deepEqual(openActions(data).map(item=>item.client),['Fictional practice · Test 0','Fictional practice · Test 2','Fictional practice · Test 3']);
});

test('return submission and closure are independent and legacy closure is preserved', () => {
  assert.equal(isClosed({returnSubmitted:true}),true);
  assert.equal(isClosed({returnSubmitted:true,closedAt:null}),false);
  const item={id:'case',caseNumber:'FICT-01',status:'Served',returnSubmitted:true,closedAt:'2026-11-01',attempts:[{reported:false}]};
  const data={...emptyData(),cases:[item]};
  assert.equal(isClosed(item),true);
  assert.equal(stats(data).completed,1);
  assert.equal(stats(data).unreported,1);
  assert.equal(openActions(data)[0].label,'Attempt not reported');
});

test('an offline attempt stays unreported after encrypted save and restore', async () => {
  const data=emptyData();
  data.cases.push({id:'case',caseNumber:'FICT-025',status:'Attempted',attempts:[{
    id:'attempt', when:'2026-11-01T06:30:00.000Z', outcome:'No answer', notes:'Fictional observation', reported:false,
  }]});
  const encrypted=await encryptData(data,'Fictional test phrase');
  assert.equal(encrypted.includes('FICT-025'),false);
  await assert.rejects(decryptData(encrypted,'Incorrect test phrase'),/Incorrect passphrase/);
  const restored=await decryptData(encrypted,'Fictional test phrase');
  assert.deepEqual(restored,data);
  assert.equal(stats(restored).unreported,1);
});

test('Central Time daylight-saving transitions preserve calendar deadlines and disambiguate timestamps', () => {
  const original=process.env.TZ;
  process.env.TZ='America/Chicago';
  try {
    assert.throws(()=>parseAttemptTime('2026-03-08T02:30'),/does not exist/);
    assert.throws(()=>parseAttemptTime('2026-11-01T01:30'),/occurs twice/);
    assert.equal(parseAttemptTime('2026-11-01T01:30','earlier'),'2026-11-01T06:30:00.000Z');
    assert.equal(parseAttemptTime('2026-11-01T01:30','later'),'2026-11-01T07:30:00.000Z');
    assert.equal(daysUntil('2026-11-02',new Date(2026,10,1)),1);
    assert.equal(daysUntil('2026-03-09',new Date(2026,2,8)),1);
  } finally {
    if(original===undefined) delete process.env.TZ;
    else process.env.TZ=original;
  }
});
