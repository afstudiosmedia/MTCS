import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { MAX_PDF_BYTES, processPdf } from './pdf.mjs';
import { createGmailIntake } from './gmail.mjs';
const port = Number(process.env.PORT || 4173);
const origin = 'http://127.0.0.1:'+port;
const gmail = createGmailIntake({origin});
const root = resolve(import.meta.dirname, '..', 'web');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.svg': 'image/svg+xml' };
let pdfBusy = false;
async function gmailRequest(req,res,url) {
  const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
  if(req.method==='GET' && url.pathname==='/oauth/gmail/callback') {
    await gmail.finish(url.searchParams);
    res.writeHead(303,{...headers,Location:'/oauth/gmail/complete'}).end();
    return;
  }
  if(req.method==='GET' && url.pathname==='/oauth/gmail/complete') {
    res.writeHead(200,{...headers,'Content-Type':'text/plain; charset=utf-8'})
      .end('Return to the MTCS tab and check the Gmail connection.');
    return;
  }
  if(req.method!=='POST' || req.headers.origin!==origin || req.headers['sec-fetch-site']!=='same-origin') {
    res.writeHead(403,headers).end();
    return;
  }
  try {
    const action=url.pathname.split('/').at(-1);
    const capability=req.headers.authorization?.replace(/^MTCS /,'');
    const result=await gmail.act(action,capability,url.searchParams.get('candidate'));
    if (action==='attachment') {
      res.writeHead(200,{...headers,'Content-Type':result.mime,
        'X-MTCS-Intake':Buffer.from(JSON.stringify({filename:result.filename,...result.intake})).toString('base64url'),
      }).end(result.bytes);
    } else {
      res.writeHead(200,{...headers,'Content-Type':'application/json'}).end(JSON.stringify(result));
    }
  } catch(error) {
    const message=error.name==='Error' ? error.message : 'Gmail request could not be completed.';
    res.writeHead(400,{...headers,'Content-Type':'text/plain; charset=utf-8'}).end(message);
  }
}

async function pdfRequest(req, res, url) {
  const mime=req.headers['content-type'];
  const type=url.pathname==='/api/document' ?
    (mime==='message/rfc822'?'email':['image/jpeg','image/png'].includes(mime)?'image':'') : '';
  if (req.method !== 'POST' || req.headers.origin !== origin
      || req.headers['sec-fetch-site'] !== 'same-origin'
      || !(type || (url.pathname==='/api/pdf' && mime==='application/pdf'))) {
    res.writeHead(403).end();
    return;
  }
  if (pdfBusy) { res.writeHead(429).end('Another PDF is being processed.'); return; }
  const selection = type ? null : url.searchParams.get('pages');
  if (selection && !/^\d{1,3}(,\d{1,3}){0,199}$/.test(selection)) {
    res.writeHead(400).end('Invalid page selection.');
    return;
  }
  pdfBusy = true;
  try {
    const chunks = [];
    let length = 0;
    for await (const chunk of req.iterator({destroyOnReturn:false})) {
      length += chunk.length;
      if (length > MAX_PDF_BYTES) {
        res.writeHead(413).end('PDF exceeds 15 MiB.');
        req.resume();
        return;
      }
      chunks.push(chunk);
    }
    const output = await processPdf(Buffer.concat(chunks,length), selection?.split(',').map(Number),type);
    res.writeHead(200, {
      'Content-Type': selection ? 'application/pdf' : 'application/json',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    }).end(output);
  } catch (error) {
    res.writeHead(422).end(type==='image'?'Image OCR failed. Check that local Tesseract is configured.':'Document processing failed. Check the file and local PDF/OCR setup.');
  } finally {
    pdfBusy = false;
  }
}

const server = createServer(async (req, res) => {
  try {
    if(req.headers.host!==new URL(origin).host) { res.writeHead(403).end(); return; }
    const url = new URL(req.url ?? '/', 'http://localhost');
    if(url.pathname.startsWith('/api/gmail/') || url.pathname.startsWith('/oauth/gmail/')) {
      await gmailRequest(req,res,url); return;
    }
    if (url.pathname === '/api/pdf' || url.pathname === '/api/document') { await pdfRequest(req,res,url); return; }
    if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405).end(); return; }
    const path = url.pathname;
    const file = resolve(root, '.' + (path === '/' ? '/index.html' : decodeURIComponent(path)));
    if (!file.startsWith(root + sep)) { res.writeHead(403).end(); return; }
    const body = await readFile(file);
    const ext = file.slice(file.lastIndexOf('.'));
    res.writeHead(200, { 'Content-Type': types[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch { res.writeHead(404).end('Not found'); }
});
server.listen(port, '127.0.0.1', () => console.log('MTCS companion: '+origin+'/'));
