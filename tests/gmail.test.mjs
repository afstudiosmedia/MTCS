import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createGmailIntake,GMAIL_SCOPE } from '../tools/gmail.mjs';

const config={
  MTCS_GMAIL_CLIENT_ID:'fictional-client',
  MTCS_GMAIL_CLIENT_SECRET:'fictional-secret',
  MTCS_GMAIL_ACCOUNT:'business@example.test',
  MTCS_GMAIL_LABEL_ID:'Label_fictional',
};
const origin='http://127.0.0.1:4173';
const response=body=>new Response(JSON.stringify(body));

test('Gmail requires explicit read-only PKCE consent and stages only the selected attachment', async () => {
  const pdf=Buffer.from('%PDF- fictional bytes');
  const body=Buffer.from('Case: FICT-321\nRespondent: Fictional Recipient');
  const calls=[];
  let challenge;
  const intake=createGmailIntake({origin,config,fetcher:async (input,options)=>{
    const url=new URL(input);
    calls.push(url.pathname);
    if(url.hostname==='oauth2.googleapis.com') {
      const verifier=options.body.get('code_verifier');
      assert.equal(createHash('sha256').update(verifier).digest('base64url'),challenge);
      assert.equal(options.body.get('redirect_uri'),origin+'/oauth/gmail/callback');
      return response({access_token:'fake',scope:GMAIL_SCOPE,token_type:'Bearer',expires_in:3600});
    }
    assert.equal(url.hostname,'gmail.googleapis.com');
    assert.equal(options.headers.Authorization,'Bearer fake');
    if(url.pathname.endsWith('/profile')) return response({emailAddress:config.MTCS_GMAIL_ACCOUNT});
    if(url.pathname.endsWith('/messages')) {
      assert.equal(url.searchParams.get('labelIds'),config.MTCS_GMAIL_LABEL_ID);
      return response({messages:[{id:'message-1'}]});
    }
    if(url.pathname.endsWith('/message-1')) return response({internalDate:123,payload:{
      headers:[{name:'From',value:'Example <client@example.test>'}],
      parts:[{filename:'fictional.pdf',mimeType:'application/pdf',body:{attachmentId:'attachment-1',size:pdf.length}},
        {mimeType:'text/plain',body:{data:body.toString('base64url'),size:body.length}}],
    }});
    if(url.pathname.endsWith('/attachments/attachment-1')) return response({data:pdf.toString('base64url')});
    throw new Error('Unexpected fixture request');
  }});
  const connection=await intake.act('start');
  const url=new URL(connection.authorize);
  challenge=url.searchParams.get('code_challenge');
  assert.equal(url.searchParams.get('scope'),GMAIL_SCOPE);
  assert.equal(url.searchParams.get('access_type'),'online');
  assert.equal(url.searchParams.get('code_challenge_method'),'S256');
  assert.equal(await intake.finish(new URLSearchParams({state:'wrong',code:'fake'})),false);
  await assert.rejects(intake.act('scan',connection.capability),/Finish read-only/);
  assert.equal(calls.length,0);
  assert.equal(await intake.finish(new URLSearchParams({state:url.searchParams.get('state'),code:'fake'})),true);
  const {items}=await intake.act('scan',connection.capability);
  assert.equal(items.length,1);
  assert.equal(calls.some(path=>path.includes('/attachments/')),false);
  const attachment=await intake.act('attachment',connection.capability,items[0].candidateId);
  assert.deepEqual(attachment.bytes,pdf);
  assert.deepEqual(attachment.intake,{mailbox:config.MTCS_GMAIL_ACCOUNT,messageId:'message-1',attachmentId:'attachment-1'});
  const cases=await intake.act('scan-cases',connection.capability);
  assert.equal(cases.items.length,2);
  const email=await intake.act('attachment',connection.capability,cases.items.find(item=>item.kind==='text').candidateId);
  assert.equal(email.mime,'text/plain; charset=utf-8');
  assert.deepEqual(email.bytes,body);
  await intake.act('disconnect',connection.capability);
  await assert.rejects(intake.act('scan',connection.capability),/expired/);
});

test('Gmail rejects an OAuth grant for a different account', async () => {
  const intake=createGmailIntake({origin,config,fetcher:async input=>String(input).endsWith('/profile')
    ? response({emailAddress:'other@example.test'})
    : response({access_token:'fake',scope:GMAIL_SCOPE,token_type:'Bearer',expires_in:3600})});
  const connection=await intake.act('start');
  const state=new URL(connection.authorize).searchParams.get('state');
  assert.equal(await intake.finish(new URLSearchParams({state,code:'fake'})),false);
  const status=await intake.act('status',connection.capability);
  assert.equal(status.connected,false);
  assert.match(status.error,/configured MTCS business/);
});
