import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyData} from '../web/model.mjs';
import {encryptData,decryptData} from '../web/vault.mjs';
import {createPortalUI} from '../web/portal-ui.mjs';
import {portalUrl,portalSuggestions,savePortalAssignment,findPortalCase} from '../web/portal-import.mjs';
const fixture=()=>({...emptyData(),clients:[{id:'sm-a',system:'ServeManager',name:'Fictional Agency A'},{id:'sm-b',system:'ServeManager',name:'Fictional Agency B'},{id:'pst-a',system:'PST',name:'Fictional Agency A'},{id:'pst-b',system:'PST',name:'Fictional Agency B'}]});
const args=(clientId,id='case-'+clientId)=>({clientId,id,jobId:'JOB-123',fields:{caseNumber:'EXAMPLE-CV-001',party:'Fictional Recipient',address:'123 Example Street',deadline:'2026-12-20'},confirmedCompany:true});
test('two ServeManager and two PST accounts keep identical job numbers independent',()=>{
 const data=fixture();for(const client of data.clients)savePortalAssignment(data,args(client.id));
 assert.equal(data.cases.length,4);for(const client of data.clients)assert.equal(findPortalCase(data,client.id,'JOB-123').id,'case-'+client.id);
 assert.throws(()=>savePortalAssignment(data,args('sm-a','duplicate')),/already imported/);
 assert.throws(()=>savePortalAssignment(data,{...args('sm-b'),caseId:'case-sm-a'}),/another account/);
});
test('job identity is separate from court case number, manual records need explicit linking',()=>{
 const data=fixture();savePortalAssignment(data,args('sm-a'));
 savePortalAssignment(data,{...args('sm-a','case-second-recipient'),jobId:'JOB-124'});assert.equal(data.cases.length,2);
 data.cases.push({id:'manual',clientId:'pst-a',caseNumber:'EXAMPLE-CV-001',attempts:[]});
 assert.throws(()=>savePortalAssignment(data,args('pst-a')),/existing assignment/);
 savePortalAssignment(data,{...args('pst-a'),caseId:'manual'});assert.equal(data.cases.length,3);assert.equal(data.cases.at(-1).portalSource.jobId,'JOB-123');
});
test('repeat review retains attempts, documents, unreported state and rejects rewriting service facts',()=>{
 const data=fixture(),item=savePortalAssignment(data,args('sm-a'));item.attempts=[{id:'attempt',when:'2026-12-03T16:00:00Z',outcome:'No answer',reported:false}];item.documents=[{jobId:'original-document'}];
 const before=structuredClone(item);savePortalAssignment(data,{...args('sm-a'),caseId:item.id});assert.deepEqual(data.cases[0].attempts,before.attempts);assert.deepEqual(data.cases[0].documents,before.documents);
 assert.throws(()=>savePortalAssignment(data,{...args('sm-a'),caseId:item.id,fields:{...args('sm-a').fields,address:'Changed address'}}),/service or return activity/);
 assert.throws(()=>savePortalAssignment(data,{...args('sm-a'),caseId:item.id,jobId:'CHANGED'}),/job number/);
});
test('imports require reviewed identity, company confirmation and real dates; all-or-nothing',()=>{
 const data=fixture();for(const bad of [{confirmedCompany:false},{clientId:'missing'},{jobId:''},{fields:{caseNumber:'',party:'Person'}},{fields:{caseNumber:'CV-1',party:'Person',deadline:'2026-02-30'}}])assert.throws(()=>savePortalAssignment(data,{...args('sm-a'),...bad}));assert.equal(data.cases.length,0);
});
test('URL references omit query tokens and fragments, reject credentials and local targets',()=>{
 assert.equal(portalUrl('https://app.servemanager.com/jobs/123?token=secret#details'),'https://app.servemanager.com/jobs/123');
 for(const url of ['http://example.com','https://user:password@example.com','file:///secret','https://127.0.0.1','https://localhost','https://appassets.androidplatform.net','https://example.local','https://example.com:8443'])assert.throws(()=>portalUrl(url));
});
test('text extraction leaves conflicts blank, never treats internal ServeManager URL ID as job number',()=>{
 const parsed=portalSuggestions('Job Number: JOB-77\nCase Number: EXAMPLE-003\nRecipient: Fictional Person\nService Address: 123 Example Street\nService Deadline: 12/20/2026');
 assert.equal(parsed.jobId,'JOB-77');assert.equal(parsed.fields.caseNumber,'EXAMPLE-003');assert.equal(parsed.fields.party,'Fictional Person');assert.equal(parsed.fields.deadline,'2026-12-20');
 assert.equal(portalSuggestions('Case Number: EXAMPLE-003').jobId,'');
 const conflicting=portalSuggestions('Case Number: EXAMPLE-003\nCase Number: EXAMPLE-004');assert(conflicting.conflicts.includes('caseNumber'));assert.equal(conflicting.fields.caseNumber,undefined);
 assert.throws(()=>portalSuggestions('Job #: JOB-1\nJob #: JOB-2'),/Several job numbers/);
 assert.throws(()=>portalSuggestions('x'.repeat(80001)),/too large/);
});
test('imported metadata survives encrypted vault roundtrip without plaintext records',async()=>{
 const data=fixture();savePortalAssignment(data,args('pst-a'));const encrypted=await encryptData(data,'Fictional portal test passphrase');assert(!encrypted.includes('Fictional Recipient'));assert.deepEqual(await decryptData(encrypted,'Fictional portal test passphrase'),data);
});

test('native results must match account and request; vault lock rejects late captures',()=>{
 let data=fixture(),shown=[],sent=[];
 const ui=createPortalUI({getData:()=>data,send:request=>{sent.push(request);return true;},isAndroid:true,modal:(title,body)=>shown.push({title,body}),toast:()=>{},esc:String,field:()=>'',area:()=>'',select:()=>'',uuid:()=> 'fictional',clientLabel:client=>client.name});
 ui.open('sm-a');const request=sent.at(-1);assert.equal(request.url,'https://www.servemanager.com/login');
 const response={ticket:request.ticket,clientId:'sm-b',text:'Case Number: EXAMPLE-001',url:'https://www.servemanager.com/jobs/1'};
 ui.receive('portal-result',JSON.stringify(response));assert.equal(shown.length,0);
 ui.receive('portal-result',JSON.stringify({...response,clientId:'sm-a',ticket:request.ticket+1}));assert.equal(shown.length,0);
 ui.receive('portal-result',JSON.stringify({...response,clientId:'sm-a'}));assert.equal(shown.at(-1).title,'Review imported assignment');
 ui.open('sm-b');const pending=sent.at(-1);ui.lock();const count=shown.length;
 ui.receive('portal-result',JSON.stringify({...response,clientId:'sm-b',ticket:pending.ticket}));assert.equal(shown.length,count);
 assert.equal(sent.at(-1).operation,'portal-cancel');
});
