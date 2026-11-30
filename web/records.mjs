function invalidateDrafts(item){for(const draft of item.returnDrafts||[])draft.stale=true;}
function recalculate(item){
 const attempts=[...(item.attempts||[])].sort((a,b)=>Date.parse(a.when)-Date.parse(b.when));
 item.status=attempts.some(a=>a.outcome==='Served')?'Served':attempts.at(-1)?.outcome==='Unable to serve'?'Unable':attempts.length?'Attempted':'Pending';
 if(item.returnSubmitted||item.closedAt){item.returnSubmitted=false;item.closedAt=null;delete item.returnSubmittedAt;}
}
export function reviseAttempt(item,id,details){
 const index=item.attempts.findIndex(attempt=>attempt.id===id);if(index<0)throw new Error('Attempt no longer exists.');
 const old=item.attempts[index],updated={...old,...details,id:old.id,reported:false};delete updated.reportedAt;delete updated.enteredAt;
 item.attempts[index]=updated;invalidateDrafts(item);recalculate(item);return updated;
}
export function removeAttempt(item,id){
 if(!item.attempts.some(attempt=>attempt.id===id))throw new Error('Attempt no longer exists.');
 item.attempts=item.attempts.filter(attempt=>attempt.id!==id);invalidateDrafts(item);recalculate(item);
}
export function queueDocumentDeletion(data,document){
 const {jobId,documentId}=document;if(!jobId||!documentId)throw new Error('Document identity is missing.');
 for(const item of data.cases){const linked=item.documents?.some(entry=>entry.jobId===jobId);item.documents=(item.documents||[]).filter(entry=>entry.jobId!==jobId);if(linked&&!item.documents.length&&!data.batches?.find(batch=>batch.id===item.batchId)?.pdf)delete item.packetPages;}
 for(const batch of data.batches||[])if(batch.nativeJobId===jobId){delete batch.nativeDocumentId;delete batch.nativeJobId;}
 data.nativeImports=(data.nativeImports||[]).filter(item=>item.id!==jobId);data.pendingNativeJobs=(data.pendingNativeJobs||[]).filter(item=>item.id!==jobId);
 const pending=data.pendingDocumentDeletes??=[];if(!pending.some(item=>item.jobId===jobId))pending.push({jobId,documentId,filename:document.filename||'Document'});
}
