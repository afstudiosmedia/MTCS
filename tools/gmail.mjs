import { createHash, randomBytes } from 'node:crypto';
import { MAX_PDF_BYTES } from './pdf.mjs';

export const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
const GMAIL_API = 'https://gmail.googleapis.com/gmail/v1/users/me';
const secret = () => randomBytes(32).toString('base64url');
const pendingAge = 10 * 60 * 1000;
const scanAge = 15 * 60 * 1000;

export function pdfParts(payload) {
  if (!payload) return [];
  const parts = [];
  const pending = [payload];
  while (pending.length) {
    const part = pending.pop();
    if (part.mimeType?.toLowerCase()==='application/pdf' && part.filename
        && part.body?.size <= MAX_PDF_BYTES && (part.body?.attachmentId || part.body?.data)) {
      parts.push(part);
    }
    pending.push(...(part.parts || []));
  }
  return parts;
}

async function json(response,limit = 5 * 1024 * 1024) {
  if (!response.ok) throw new Error('Google rejected the Gmail request. Check the connection or reconnect.');
  const chunks=[];
  let length=0;
  for await (const chunk of response.body) {
    length+=chunk.length;
    if(length>limit) throw new Error('Gmail response exceeded the intake limit.');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks,length)); }
  catch { throw new Error('Google returned an unexpected response.'); }
}

export function createGmailIntake({origin, config=process.env, fetcher=fetch, clock=Date.now}) {
  const clientId=config.MTCS_GMAIL_CLIENT_ID;
  const clientSecret=config.MTCS_GMAIL_CLIENT_SECRET;
  const mailbox=config.MTCS_GMAIL_ACCOUNT?.trim().toLowerCase();
  const label=config.MTCS_GMAIL_LABEL_ID;
  let session;

  async function gmail(token,path,params,limit) {
    const url=new URL(GMAIL_API+path);
    for (const [key,value] of Object.entries(params || {})) url.searchParams.set(key,value);
    return json(await fetcher(url,{
      headers:{Authorization:'Bearer '+token}, redirect:'error', signal:AbortSignal.timeout(25_000),
    }),limit);
  }

  function start() {
    if(!clientId || !clientSecret || !mailbox || !label) throw new Error('Configure the Windows Gmail client and assignment label first.');
    const state=secret(), verifier=secret();
    session={state,verifier,capability:secret(),expires:clock()+pendingAge};
    const authorize=new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authorize.search=new URLSearchParams({
      client_id:clientId,redirect_uri:origin+'/oauth/gmail/callback',response_type:'code',
      scope:GMAIL_SCOPE,access_type:'online',login_hint:mailbox,prompt:'select_account consent',
      state,code_challenge_method:'S256',code_challenge:createHash('sha256').update(verifier).digest('base64url'),
    });
    return {authorize:authorize.href,capability:session.capability,mailbox};
  }

  async function finish(query) {
    const current=session;
    if(!current?.state || current.state!==query.get('state') || clock()>=current.expires) return false;
    delete current.state;
    const verifier=current.verifier;
    delete current.verifier;
    try {
      const code=query.get('code');
      if(!code) throw new Error('Gmail access was declined.');
      const grant=await json(await fetcher('https://oauth2.googleapis.com/token',{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(25_000),
        body:new URLSearchParams({
          code,client_id:clientId,client_secret:clientSecret,code_verifier:verifier,
          grant_type:'authorization_code',redirect_uri:origin+'/oauth/gmail/callback',
        }),
      }));
      if(typeof grant.access_token!=='string' || grant.scope!==GMAIL_SCOPE || String(grant.token_type).toLowerCase()!=='bearer') {
        throw new Error('Google did not grant the expected read-only permission.');
      }
      const profile=await gmail(grant.access_token,'/profile');
      if (profile.emailAddress?.toLowerCase()!==mailbox) throw new Error('Choose the configured MTCS business Gmail account.');
      if(session!==current) return false;
      current.token=grant.access_token;
      current.expires=clock()+Math.min(Number(grant.expires_in)||0,3600)*1000;
      return true;
    } catch(error) {
      if(session===current) current.failure=/^(Gmail access|Google did not grant|Choose the configured)/.test(error.message)
        ? error.message : 'Gmail authorization failed. Check the desktop OAuth setup.';
      return false;
    }
  }

  function authorized(capability) {
    if(!session || !capability || capability!==session.capability || clock()>=session.expires) {
      throw new Error('The Gmail session has expired. Connect again.');
    }
    return session;
  }

  async function scan(current,caseMode=false) {
    const query={labelIds:label,q:caseMode?'newer_than:30d':'has:attachment filename:pdf newer_than:30d',maxResults:'25'};
    const listing=await gmail(current.token,'/messages',query);
    const candidates=new Map();
    for (const {id} of listing.messages || []) {
      const item=await gmail(current.token,'/messages/'+encodeURIComponent(id),{
        format:'full',fields:'id,internalDate,payload',
      });
      if(caseMode && candidates.size<50) {
        const stack=item.payload?[item.payload]:[];
        while(stack.length){
          const part=stack.shift();
          if(part.mimeType?.toLowerCase()==='text/plain' && !part.filename
              && part.body?.size<=120000 && (part.body?.data || part.body?.attachmentId)) {
            const candidateId=secret();
            candidates.set(candidateId,{
              candidateId,messageId:id,attachmentId:'body',kind:'text',
              remoteId:part.body.attachmentId,inline:part.body.data,
              filename:item.payload.headers?.find(header=>header.name.toLowerCase()==='subject')?.value?.slice(0,240)||'Email text',
              sender:item.payload.headers?.find(header=>header.name.toLowerCase()==='from')?.value?.slice(0,240)||'',
              date:Number(item.internalDate)||0,
            });
            break;
          }
          stack.push(...(part.parts||[]));
        }
      }
      for (const part of pdfParts(item.payload)) {
        if(candidates.size>=50) break;
        const candidateId=secret();
        candidates.set(candidateId,{
          candidateId, messageId:id, attachmentId:part.body.attachmentId || part.partId || 'root',
          remoteId:part.body.attachmentId,
          filename:part.filename.slice(0,240), size:part.body.size,
          date:Number(item.internalDate)||0,
          sender:item.payload.headers?.find(header=>header.name.toLowerCase()==='from')?.value?.slice(0,240)||'',
          inline:part.body.data,
        });
        if(candidates.size>=50) break;
      }
      if(candidates.size>=50) break;
    }
    current.candidates=candidates;
    current.scanExpires=clock()+scanAge;
    return {
      items:[...candidates.values()].map(({remoteId,inline,...metadata})=>metadata),
      limited:!!listing.nextPageToken || candidates.size===50,
    };
  }

  async function download(current, id) {
    const item=current.candidates?.get(id);
    if(!item || clock()>=current.scanExpires) throw new Error('Scan the assignment label again to refresh the list.');
    const attachment=item.remoteId ? await gmail(current.token,
      '/messages/'+encodeURIComponent(item.messageId)+'/attachments/'+encodeURIComponent(item.remoteId),null,22*1024*1024)
      : { data:item.inline };
    if(typeof attachment.data!=='string' || attachment.data.length>20*1024*1024+4) throw new Error('Email item is too large or unreadable.');
    const bytes=Buffer.from(attachment.data,'base64url');
    const intake={mailbox,messageId:item.messageId,attachmentId:item.attachmentId};
    if(item.kind==='text') {
      if(bytes.length>120000) throw new Error('Email text is too large.');
      return {filename:item.filename,bytes,intake,mime:'text/plain; charset=utf-8'};
    }
    if(bytes.length>MAX_PDF_BYTES || bytes.subarray(0,5).toString()!=='%PDF-') throw new Error('Attachment is not a supported PDF.');
    return {filename:item.filename,bytes,intake,mime:'application/pdf'};
  }

  async function act(action,capability,id) {
    if(action==='start') return start();
    const current=authorized(capability);
    if(action==='disconnect') { session=undefined; return {}; }
    if(action==='status') return {connected:!!current.token,mailbox,error:current.failure||''};
    if(!current.token) throw new Error('Finish read-only Gmail authorization first.');
    if(action==='scan') return scan(current);
    if(action==='scan-cases') return scan(current,true);
    if(action==='attachment') return download(current,id);
    throw new Error('Unknown Gmail operation.');
  }
  return {act,finish};
}
