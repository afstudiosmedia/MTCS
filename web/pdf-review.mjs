import { recognizePage, reconcilePages } from './detainers.mjs';
import { duplicateCase } from './model.mjs';
import { uuid } from './vault.mjs';

export async function readDetainerPdf(file) {
  if (!file || file.size > 15 * 1024 * 1024) throw new Error('Choose a PDF no larger than 15 MiB.');
  const response = await fetch('/api/pdf', {
    method:'POST', headers:{'Content-Type':'application/pdf'}, body:file,
  });
  if (!response.ok) throw new Error(await response.text());
  const result = await response.json();
  return {
    filename:file.name,
    sha256:result.sha256,
    original:result.original,
    pages:result.pages.map(recognizePage),
  };
}

export function stageDetainerPdf(data, batchId, pdf) {
  if (data.batches.some(batch=>batch.id!==batchId && batch.pdf?.sha256===pdf.sha256)) {
    throw new Error('This original PDF is already attached to another batch.');
  }
  if(pdf.intake && data.batches.some(batch=>{
    const source=batch.pdf?.intake;
    return source?.mailbox===pdf.intake.mailbox && source.messageId===pdf.intake.messageId
      && source.attachmentId===pdf.intake.attachmentId;
  })) throw new Error('This Gmail attachment has already been staged.');
  const batch = data.batches.find(item=>item.id===batchId);
  if (!batch || batch.pdf) throw new Error('Choose a batch without an attached PDF.');
  batch.pdf = pdf;
  batch.pdfPages = pdf.pages.length;
}

export function confirmDetainerReview(data, batchId, rows, now) {
  const batch = data.batches.find(item=>item.id===batchId);
  const { packets, issues } = reconcilePages(rows,batch.expected);
  const blocked = issues.some(issue=>['unassigned-page','missing-side','duplicate-side','duplicate-page','conflicting-field'].includes(issue.kind));
  if (blocked || !packets.length) throw new Error('Resolve unassigned pages and incomplete or duplicate pairs before creating cases.');
  if (batch.pdf.reviewedAt) throw new Error('This PDF review was already confirmed.');
  const existing = new Map(data.cases.filter(item=>item.batchId===batchId)
    .map(item=>[item.caseNumber.trim().toUpperCase(),item]));
  for (const packet of packets) {
    const front=rows.find(row=>row.page===packet.pages[0]);
    const item = existing.get(packet.caseNumber);
    if (item) {
      item.packetPages = packet.pages;
    } else {
      if (duplicateCase(data,batch.clientId,packet.caseNumber)) {
        throw new Error('A reviewed case number belongs to a different batch for this account.');
      }
      data.cases.push({
        id:uuid(), clientId:batch.clientId, batchId, type:'Detainer',
        caseNumber:packet.caseNumber, party:front.party||'', address:front.address||'',
        deadline:batch.deadline || '', courtDate:batch.courtDate || '',
        status:'Pending', returnSubmitted:false, closedAt:null, attempts:[],
        createdAt:now, emailRef:batch.source || '', packetPages:packet.pages,
      });
    }
  }
  batch.pdf.pages = rows.map(({text,...metadata})=>metadata);
  batch.pdf.reviewedAt = now;
  batch.pdf.exceptions = issues;
}

function decodedPdf(base64) {
  return Uint8Array.from(atob(base64),character=>character.charCodeAt(0));
}

export async function packetPdf(pdf, pages) {
  const original = decodedPdf(pdf.original);
  if (!pages) return new Blob([original],{type:'application/pdf'});
  const response = await fetch('/api/pdf?pages='+pages.join(','),{
    method:'POST', headers:{'Content-Type':'application/pdf'}, body:original,
  });
  if (!response.ok) throw new Error(await response.text());
  return response.blob();
}
