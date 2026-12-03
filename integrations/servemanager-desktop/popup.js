import {encryptData} from './vault.mjs';
const $=id=>document.getElementById(id);
$('scan').addEventListener('submit',async event=>{
 event.preventDefault();const phrase=$('passphrase').value,label=$('company').value.trim();
 if(phrase.length<10||phrase!==$('confirm').value){$('status').textContent='Use matching passphrases of at least 10 characters.';return;}
 $('start').disabled=true;$('status').textContent='Reading the current job list and each job’s details…';
 try{
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});if(!tab?.id)throw new Error('Open ServeManager’s Jobs list first.');
  await chrome.scripting.executeScript({target:{tabId:tab.id},files:['scan.js']});
  const results=await chrome.scripting.executeScript({target:{tabId:tab.id},func:async()=>{try{return {batch:await mtcsScanListedJobs()};}catch(error){return {error:error.message||'The scan was interrupted.'};}}});
  const result=results[0]?.result;if(result?.error)throw new Error(result.error);if(!result?.batch)throw new Error('No completed batch was returned.');
  const encrypted=await encryptData({...result.batch,companyLabel:label},phrase);
  const url=URL.createObjectURL(new Blob([encrypted],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='MTCS-encrypted-jobs-'+new Date().toISOString().slice(0,10)+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
  $('passphrase').value='';$('confirm').value='';$('status').textContent=`${result.batch.jobs.length} jobs scanned. Encrypted file downloaded.\nIn MTCS, open this company under Clients & portals → Import assigned job → Import encrypted job batch. Enter the transfer passphrase to review the assignments.`;
 }catch(error){$('status').textContent=error.message||'The scan could not finish.';}
 finally{$('start').disabled=false;}
});
