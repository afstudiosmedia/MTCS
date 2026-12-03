import {createPortalUI} from './portal-ui.mjs';
import {createSyncUI} from './sync-ui.mjs';
import {localVault} from './sync-merge.mjs';
import {unifiedPartyFields,sameParty,recipientNames} from './review-fields.mjs';
import {reviseAttempt,removeAttempt} from './records.mjs';
import {installAddressSuggestions} from './addresses.mjs';
import {attemptDefaults,attemptDetails,SERVICE_METHODS,ATTEMPT_NOTE_PRESETS,applyNotePreset,notePresetFor,outcomeServiceMethod} from './attempts.mjs';
import { nextReminder, DEFAULT_REMINDERS } from './reminders.mjs';
import { createNativeIntake } from './native-intake.mjs';
import { emptyData,validateData,localDate,shiftDate,daysUntil,stats,openActions,batchStatus,duplicateCase,parseBulkRows,caseState,caseMatches,needsReturn,hasUnreported,isClosed,clientLabel,caseLabel,reportingState,updateReporting,parseAttemptTime,TYPES,SUCCESSFUL_OUTCOMES,UNSUCCESSFUL_OUTCOMES,LEGACY_OUTCOMES,isServedOutcome,attemptCaseStatus } from './model.mjs';
import { uuid,cryptoReady,encryptData,decryptData,isVault } from './vault.mjs';
import { readVault, writeVault, isPcStorage } from './storage.mjs';
import { extractCaseFields } from './intake.mjs';
import { affidavitDefaults, affidavitTitle } from './affidavit.mjs';
import { reconcilePages } from './detainers.mjs';
import { readDetainerPdf, stageDetainerPdf, confirmDetainerReview, packetPdf } from './pdf-review.mjs';

const $=id=>document.getElementById(id);
const htmlEscape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const esc=htmlEscape;
const moneyFreeFormat=n=>Number.isFinite(n)?n:0;
let data=null, passphrase='', view='dashboard', search='', filterClient='all', filterStatus='open', activeModal=null, toastHandle=null, saveChain=Promise.resolve(), lastTouch=Date.now();
let biometricStatus='unavailable', unlocking=false, caseIntake=null;
let session=0, ciphertext=null, backupPort=null, pendingRestore=null, restoring=false, pickerSession=null;
const isAndroid = location.origin === 'https://appassets.androidplatform.net';
const MAX_BACKUP = 25 * 1024 * 1024; // Metadata only; native documents use streamed encrypted storage.
let pdfTarget=null, pdfUrl=null, gmailCapability=null, nativePdf=null, pageRequest=0;
const findCase=id=>data.cases.find(c=>c.id===id);
const findBatch=id=>data.batches.find(b=>b.id===id);
const findClient=id=>data.clients.find(c=>c.id===id);
const clientName=id=>findClient(id)?clientLabel(findClient(id)):'Unassigned';
const shortDate=d=>d?new Date(`${d}T12:00:00`).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'}):'Not set';
const tag=(text,style='neutral')=>`<span class="badge ${style}">${esc(text)}</span>`;
const isoNow=()=>new Date().toISOString();
const toast=message=>{ $('toast').textContent=message;$('toast').classList.remove('hidden');clearTimeout(toastHandle);toastHandle=setTimeout(()=>$('toast').classList.add('hidden'),3800); };
const notice=message=>{ $('vaultMessage').textContent=message;};
const cleanText=(value,max=4000)=>String(value??'').trim().slice(0,max);
const validUrl=value=>!value||/^https:\/\/[a-z0-9.-]+(?::\d+)?(?:[/?#][^\s]*)?$/i.test(value);
const field=(label,name,value='',type='text',extra='')=>`<div class="form-field"><label for="fld-${esc(name)}">${esc(label)}</label><input id="fld-${esc(name)}" name="${esc(name)}" type="${esc(type)}" value="${esc(value)}" ${extra}></div>`;
const area=(label,name,value='',hint='')=>`<div class="form-field full"><label for="fld-${esc(name)}">${esc(label)}</label><textarea id="fld-${esc(name)}" name="${esc(name)}" placeholder="${esc(hint)}">${esc(value)}</textarea></div>`;
const select=(label,name,options,value='',extra='')=>`<div class="form-field"><label for="fld-${esc(name)}">${esc(label)}</label><select id="fld-${esc(name)}" name="${esc(name)}" ${extra}>${options.map(([k,v])=>`<option value="${esc(k)}" ${k===value?'selected':''}>${esc(v)}</option>`).join('')}</select></div>`;
const submitRow=(label='Save')=>`<div class="form-actions"><button type="button" class="button subtle" data-action="close-modal">Cancel</button><button type="submit" class="button primary">${esc(label)}</button></div>`;

const nativeIntake=isAndroid?createNativeIntake({getData:()=>data,change,send:sendAndroid,modal,toast,esc,clientLabel,reviewText:reviewIntake}):null;
const portalUI=createPortalUI({getData:()=>data,change,send:sendAndroid,isAndroid,modal,closeModal,toast,esc,field,area,select,uuid,clientLabel});
const addressSuggestions=installAddressSuggestions({getData:()=>data,lookup:isAndroid?async query=>{await nativeIntake.unlock();return nativeIntake.suggestAddresses(query);}:null});

const syncUI=createSyncUI({isAndroid,isPcStorage,getState:()=>({data,passphrase,session,activeModal,ciphertext}),queue:enqueueSync,apply:applySynced,modal,closeModal,toast,esc,field,select});
function enqueueSync(operation){const pending=saveChain.then(operation);saveChain=pending.catch(()=>{});return pending;}
async function applySynced(shared,ticket,options={}){
  if(!data||ticket!==session||activeModal)return false;
  const updated=validateData(isPcStorage?shared:localVault(shared,data));
  const encrypted=options.alreadySaved||await encryptData(updated,passphrase);
  if(!data||ticket!==session||activeModal)return false;
  if(encrypted.length>MAX_BACKUP)throw new Error('Synchronized records exceed the encrypted vault limit. Local records retained.');
  if(!options.alreadySaved)await writeVault(encrypted,ciphertext);
  if(ticket!==session)return false;data=updated;ciphertext=encrypted;const touched=lastTouch;render();lastTouch=touched;updateReminder();return true;
}
async function change(action) {
  const ticket = session;
  const operation = saveChain.then(async () => {
    if (!data || ticket !== session || restoring) return false;
    const updated = JSON.parse(JSON.stringify(data));
    action(updated);
    updated.updatedAt = isoNow();
    const encrypted = await encryptData(validateData(updated), passphrase);
    if (encrypted.length > MAX_BACKUP) throw new Error('This change would exceed the 25 MiB encrypted backup limit. The vault was not changed.');
    if (ticket !== session) return false;
    await writeVault(encrypted, ciphertext);
    if (ticket !== session) return false;
    data = updated;
    ciphertext = encrypted;
    render();
    updateReminder();
    syncUI.changed();
    return true;
  }).catch(error => {
    if (ticket === session) toast(error.message || 'Save failed. No change was kept.');
    return false;
  });
  saveChain = operation;
  return operation;
}
function setLocked() {
  syncUI.locked();
  session++;
  nativeIntake?.lock();
  portalUI.lock();
  sendAndroid({operation:'bio-cancel'});
  caseIntake=null;
  disconnectGmail();
  data=null;passphrase='';ciphertext=null;view='dashboard';search='';filterClient='all';filterStatus='open';
  closeModal();
  pdfTarget=null;
  $('content').replaceChildren();
  $('toast').classList.add('hidden');
  $('toast').textContent='';
  $('appShell').classList.add('hidden');$('vaultScreen').classList.remove('hidden');
  $('vaultPass').value='';$('vaultConfirm').value='';
  void setVaultMode();
}
async function setVaultMode() {
  const ticket=session;
  let has;
  try {
    await saveChain;
    has=!!await readVault();
  } catch {
    if (ticket===session) notice('Encrypted storage is unavailable. Check device storage and reopen MTCS.');
    return;
  }
  if(ticket!==session || data) return;
  $('confirmWrap').classList.toggle('hidden',has);$('vaultConfirm').required=!has;
  $('vaultSubmit').disabled=false;
  $('bioUnlock').classList.toggle('hidden',!has||biometricStatus!=='enabled');
  $('vaultSubmit').textContent=has?'Unlock command center':'Create private vault';
  notice(has?(isPcStorage?'Unlock the shared encrypted vault stored on your PC.':'Unlock your encrypted assignment tracker. Your information stays on this device.'):(isPcStorage?'Create a shared PC vault or restore your Android backup below. Use the vault passphrase on each device.':'No vault exists yet. Create a passphrase to start; it cannot be recovered if lost.'));
}
function unlock(event) {
  event.preventDefault();
  void unlockWith($('vaultPass').value);
}

async function unlockWith(pw,fromBiometric=false) {
  if (!cryptoReady()){notice('Secure encryption is unavailable. Open via HTTPS or localhost, or use the Android build.');return;}
  if(pw.length<10){notice('Please use at least 10 characters.');return;}
  if(restoring||unlocking||data) return;
  unlocking=true;
  const ticket=session;
  $('vaultSubmit').disabled=true;
  try {
    await saveChain;
    let encrypted = await readVault();
    let unlocked;
    if (!encrypted) {
      if(fromBiometric) throw new Error('No vault exists on this device.');
      if(pw!==$('vaultConfirm').value)throw new Error('Passphrases do not match');
      unlocked=emptyData();
      encrypted=await encryptData(unlocked,pw);
      if(ticket!==session) return;
      saveChain=writeVault(encrypted,null);
      await saveChain;
    } else {
      unlocked=validateData(await decryptData(encrypted,pw));
    }
    if(ticket!==session) return;
    data=unlocked;passphrase=pw;ciphertext=encrypted;
    $('vaultPass').value='';$('vaultConfirm').value='';
    $('vaultScreen').classList.add('hidden');$('appShell').classList.remove('hidden');lastTouch=Date.now();render();updateReminder();
    void syncUI.unlocked();
    void nativeIntake?.checkExternal().catch(()=>{});
  } catch(err) {
    saveChain=saveChain.catch(()=>{});
    if(ticket===session) notice(err.message||'Unable to open vault');
  }
  finally { unlocking=false; $('vaultSubmit').disabled=false; }
}
const overviewCard=(heading,value,caption,icon,color='')=>`<article class="stat-card ${color}"><div class="stat-heading"><span>${heading}</span><span class="stat-icon">${icon}</span></div><strong class="stat-number">${value}</strong><span class="stat-note">${caption}</span></article>`;
function dashboard() {
  const s=stats(data),actions=openActions(data).slice(0,8);
  const batches=[...data.batches].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,3);
  return `<div class="content-heading"><div><h2>Good to have everything in one place.</h2><p>Here’s what needs attention today—not everything at once.</p></div></div>
    <div class="stats">${overviewCard('Active cases',s.active,'Not yet closed','▤')}${overviewCard('Due within 3 days',s.due,'Includes overdue work','◷','amber')}${overviewCard('Returns outstanding',s.returns,'Served or unable to serve','↗','red')}${overviewCard('Portal updates needed',s.unreported,'Cases with unreported attempts','✓','green')}</div>
    <p class="muted">${s.completed} closed assignments</p><div class="dashboard-grid"><div>
      <section class="panel"><div class="panel-head"><div><h3>Needs your attention</h3><p>Urgent deadlines and unfinished reporting</p></div><button class="button small subtle" data-view="cases">All cases</button></div><div class="panel-content">${actions.length?actions.map(a=>`<div class="action-row"><div class="action-main"><div class="action-title">${esc(a.caseNumber)} · ${esc(a.party||'Unnamed party')}</div><div class="action-sub">${esc(a.client)}</div></div><div class="action-side">${tag(a.label,a.rank<=1?'urgent':a.rank<=2?'warning':'neutral')}<div style="margin-top:8px"><button class="button small" data-action="case-detail" data-id="${esc(a.caseId)}">Open</button></div></div></div>`).join(''):`<div class="empty"><span class="empty-icon">✓</span>No urgent assignments recorded. Add a client and your first case to get started.</div>`}</div></section>
      <div class="notice"> <strong>Remember:</strong> Recording an attempt here does not submit it to ServeManager, PST, or a client's portal. Mark it reported only after entering it in the required system.</div>
    </div><div>
      <section class="panel"><div class="panel-head"><div><h3>Detainer batches</h3><p>Group the workload; track each file</p></div><button class="button small subtle" data-view="batches">View all</button></div>${batches.length?batches.map(b=>batchTile(b,true)).join(''):`<div class="empty">No batches yet.<br><button class="button small" style="margin-top:14px" data-action="new-batch">+ Create batch</button></div>`}</section>
      <section class="panel"><div class="panel-head"><h3>Quick actions</h3></div><div class="panel-content" style="display:grid;gap:9px"><button class="button" data-action="new-case">+ Add an assignment</button><button class="button" data-action="new-batch">+ Add a detainer batch</button>${isAndroid?'<button class="button" data-action="native-gmail">Gmail Intake</button><button class="button" data-action="native-scanner">Document Scanner</button>':''}<button class="button" data-action="new-client">+ Add a client / portal</button></div></section>
    </div></div>`;
}
function batchTile(b,compact=false) {
  const s=batchStatus(b,data);const issues=[];if(b.pdf&&!b.pdf.reviewedAt)issues.push('PDF review pending');if(s.countMismatch)issues.push('Case count not reconciled');if(s.pageMismatch)issues.push('PDF page count needs review');
  return `<div class="batch-card"><div class="batch-top"><div><button class="clickable-title" data-action="batch-detail" data-id="${esc(b.id)}">${esc(b.name)}</button><div class="batch-meta">${esc(clientName(b.clientId))} · ${s.actual} of ${s.expected||'?'} cases entered</div></div>${issues.length?tag('Review', 'warning'):tag(`${s.progress}% closed`,'good')}</div><div class="batch-bar"><div class="batch-fill" style="width:${s.progress}%"></div></div><div class="batch-meta">${s.closed} cases closed${b.courtDate?' · Court '+shortDate(b.courtDate):''}${issues.length?' · '+issues.join(' / '):''}</div>${compact?'':`<div class="batch-actions"><button class="button small" data-action="batch-detail" data-id="${esc(b.id)}">Open batch</button><button class="button small subtle" data-action="bulk-add" data-id="${esc(b.id)}">Paste case list</button><button class="button small subtle" data-action="edit-batch" data-id="${esc(b.id)}">Edit</button></div>`}</div>`;
}
function casesPage(){
  const matching=data.cases.filter(c=>caseMatches(c,search,filterClient) && (filterStatus==='all'||(filterStatus==='open'&&!isClosed(c))||(filterStatus==='closed'&&isClosed(c))||(filterStatus==='due'&&daysUntil(c.deadline)!==null&&daysUntil(c.deadline)<=3&&!c.returnSubmitted)||(filterStatus==='report'&&hasUnreported(c))));
  matching.sort((a,b)=>Number(isClosed(a))-Number(isClosed(b))||(a.deadline||'9999').localeCompare(b.deadline||'9999'));
  return `<div class="content-heading"><div><h2>All assignments</h2><p>One queue across every client and reporting system.</p></div><div class="inline-actions"><button class="button" data-action="intake-case">${isPcStorage?'Text intake':'Scan case'}</button><button class="button primary" data-action="new-case">+ Add case</button></div></div>
  <div class="section-controls"><input id="caseSearch" aria-label="Search assignments" type="search" placeholder="Search case #, party, address…" value="${esc(search)}"/><select id="statusFilter" aria-label="Filter by status">${[['open','Open cases'],['due','Due soon'],['report','Portal update needed'],['closed','Closed'],['all','All statuses']].map(([v,l])=>`<option value="${v}" ${filterStatus===v?'selected':''}>${l}</option>`).join('')}</select><select id="clientFilter" aria-label="Filter by client"><option value="all">All clients</option>${data.clients.map(c=>`<option value="${esc(c.id)}" ${filterClient===c.id?'selected':''}>${esc(clientLabel(c))}</option>`).join('')}</select></div>
  <section class="panel" id="caseList">${caseRows(matching)}</section>`;
}
function caseRows(cases){if(!cases.length)return `<div class="empty"><span class="empty-icon">▤</span>No matching assignments. Add a case or change your filters.</div>`;
return cases.map(c=>{let d=daysUntil(c.deadline);let severity=isClosed(c)?'good':d!==null&&d<=1?'urgent':d!==null&&d<=3?'warning':'neutral';let label=isClosed(c)?'Closed':d!==null&&d<0?'Overdue '+Math.abs(d)+'d':d===0?'Due today':d===1?'Due tomorrow':caseState(c);
return `<div class="case-row"><div><button class="clickable-title case-title" data-action="case-detail" data-id="${esc(c.id)}">${esc(caseLabel(c))}</button><div class="case-sub">${esc(c.party||'No party entered')} · ${esc(clientName(c.clientId))}</div><div class="case-sub">${esc(c.type)}${c.deadline?' · Deadline '+shortDate(c.deadline):''}</div></div><div class="case-status">${tag(label,severity)}${hasUnreported(c)?`<div style="margin-top:6px">${tag('Portal update','warning')}</div>`:''}</div><div class="case-actions"><button class="button small" data-action="case-detail" data-id="${esc(c.id)}">Open</button><button class="button small primary" data-action="new-attempt" data-id="${esc(c.id)}" ${c.returnSubmitted?'disabled':''}>+ Attempt</button></div></div>`;}).join('')}
function batchesPage(){return `<div class="content-heading"><div><h2>Detainer batches</h2><p>One packet. Individual accountability for every case.</p></div>${isAndroid?'<button class="button" data-action="native-scanner">Document Scanner</button>':''}<button class="button primary" data-action="new-batch">+ New batch</button></div><div class="notice">${isAndroid?'Import PDFs through Document Scanner or Gmail Intake, review page matches, and approve cases on this device.':isPcStorage?'Track batches and paste case lists here. Scan documents with Android MTCS and transfer an encrypted backup.':'Attach a batch PDF to extract text, review page pairs, and create linked print packets.'}</div><div class="panel" style="margin-top:19px">${data.batches.length?[...data.batches].reverse().map(b=>batchTile(b)).join(''):`<div class="empty"><span class="empty-icon">▧</span>No batches recorded. Create one for your next detainer packet.</div>`}</div>`;}
function clientsPage(){return `<div class="content-heading"><div><h2>Clients & portals</h2><p>Remember which account needs which update.</p></div><button class="button primary" data-action="new-client">+ Add client</button></div><section class="panel">${data.clients.length?data.clients.map(c=>`<div class="portal-row"><div><strong>${esc(c.name)}</strong><small>${esc(c.system||'Manual')} ${c.account?' · '+esc(c.account):''}</small><small>${data.cases.filter(x=>x.clientId===c.id&&!isClosed(x)).length} open cases</small></div><div class="inline-actions"><button class="button small primary" data-action="portal-import" data-id="${esc(c.id)}">Import assigned job</button>${c.url?`<a class="button small" href="${esc(c.url)}" rel="noopener noreferrer">Open portal</a>`:''}<button class="button small subtle" data-action="edit-client" data-id="${esc(c.id)}">Edit</button></div></div>`).join(''):`<div class="empty"><span class="empty-icon">◫</span>Add your ServeManager, PST, proprietary portal, and direct-email clients here. Use a separate client entry for every company login. Import assigned jobs from each account.</div>`}</section>`}
function settingsPage(){return `<div class="content-heading"><div><h2>Security & backups</h2><p>Keep your assignment records under your control.</p></div></div><section class="panel"><div class="panel-head"><h3>Encrypted local vault</h3></div><div class="panel-content"><div class="notice good">${isPcStorage?'Your browser encrypts the case database with your vault passphrase before saving it on your PC. Phone access uses your private HTTPS connection.':'The case database is encrypted locally with AES-GCM. Optional synchronization sends encrypted records only to the private PC you connect.'}</div><p class="hint">${isPcStorage?'This PC vault refreshes automatically while unlocked. Client reporting remains manual.':'Client reporting is manual. Move records between devices with an encrypted backup.'}</p><div class="backup-actions">${biometricSetting()}${isAndroid?'<button class="button" data-action="reminder-options">Configure work reminders</button>':''}<button class="button" data-action="server-profile">Process server details</button>${isAndroid?`<button class="button" data-action="toggle-reminder">${reminderEnabled()?'Disable deadline reminders':'Enable deadline reminders'}</button>`:''}<button class="button primary" data-action="backup">Export encrypted backup</button><button class="button" data-action="restore">Restore encrypted backup</button><button class="button subtle" data-action="lock">Lock vault</button></div><p class="fineprint">An encrypted backup still requires its original passphrase. Store the file safely. Restoring a backup replaces the data on this device after confirmation.</p></div></section>
  ${syncUI.panel()}<section class="panel"><div class="panel-head"><h3>Fictional practice records</h3></div><div class="panel-content"><button class="button subtle" data-action="example">Add fictional example records (empty vault only)</button></div></section>`;}
function render(){if(!data)return;lastTouch=Date.now();const name={dashboard:'Overview',cases:'Assignments',batches:'Detainer batches',clients:'Clients & portals',settings:'Security & backup'}[view];$('pageTitle').textContent=name;
  for(const btn of document.querySelectorAll('[data-view]'))btn.classList.toggle('active',btn.dataset.view===view);
  $('content').innerHTML=({dashboard,batches:batchesPage,clients:clientsPage,cases:casesPage,settings:settingsPage}[view]||dashboard)();}
function go(next){view=next;search='';filterStatus='open';filterClient='all';closeModal();render();window.scrollTo(0,0);}
function modal(title,content){addressSuggestions.reset();$('printSheet').replaceChildren();clearPdfUrl();activeModal=title;$('dialogTitle').textContent=title;$('dialogBody').innerHTML=content;$('dialogOverlay').classList.remove('hidden');$('dialogBody').querySelector('input,select,textarea,button')?.focus();}
function closeModal(){addressSuggestions.reset();$('printSheet').replaceChildren();clearPdfUrl();activeModal=null;pendingRestore=null;$('dialogOverlay').classList.add('hidden');$('dialogBody').innerHTML='';$('dialogTitle').textContent='';}
function clientForm(existing){modal(existing?'Edit client':'Add client',`<form data-form="client" data-id="${esc(existing?.id||'')}"><div class="form-grid">${field('Client / law office','name',existing?.name,'text','required maxlength="120"')}${select('Reporting system','system',[['ServeManager','ServeManager'],['PST','PST'],['Proprietary','Proprietary portal'],['Manual','Manual / email'],['Other','Other']],existing?.system||'ServeManager')}${field('Account label (optional)','account',existing?.account,'text','maxlength="120"')}${field('HTTPS client portal URL (optional)','url',existing?.url,'url','placeholder="https://…"')}</div>${submitRow(existing?'Save client':'Add client')}</form>`);}
function batchForm(existing){modal(existing?'Edit detainer batch':'New detainer batch',`<form data-form="batch" data-id="${esc(existing?.id||'')}"><div class="form-grid">${field('Batch name','name',existing?.name||`Detainers · ${localDate()}`,'text','required maxlength="120"')}${select('Client','clientId',[['','Choose client…'],...data.clients.map(c=>[c.id,clientLabel(c)])],existing?.clientId||'', 'required')}${field('Expected number of detainers','expected',existing?.expected??'','number','min="1" max="1000" required')}${field('PDF page count (if known)','pdfPages',existing?.pdfPages??'','number','min="0" max="10000"')}${field('Court date','courtDate',existing?.courtDate||'','date')}${field('Service deadline','deadline',existing?.deadline||'','date')}${field('Email subject / batch reference','source',existing?.source||'','text','maxlength="300"')}</div>${area('Notes','notes',existing?.notes||'','Original PDF remains in Gmail; link or identify it here.')}${submitRow(existing?'Save batch':'Create batch')}</form>`);}
function caseForm(existing,defaultBatch='',suggested=null){const values=existing||suggested||{};const batch=findBatch(defaultBatch)||findBatch(existing?.batchId);modal(existing?'Edit assignment':suggested?'Review scanned case':'New assignment',`${suggested?'<p>Verify the suggested fields and select a client before saving.</p>':''}<form data-form="case" data-id="${esc(existing?.id||'')}" data-imported="${suggested?'yes':'no'}"><div class="form-grid">${field('Case number','caseNumber',values.caseNumber||'','text',(existing?.portalSource?'':'required ')+ 'maxlength="160"')}${select('Client','clientId',[['','Choose client…'],...data.clients.map(c=>[c.id,clientLabel(c)])],existing?.clientId||values.clientId||batch?.clientId||'', 'required')}${select('Assignment type','type',TYPES.map(x=>[x,x]),values.type||'Detainer')}${select('Detainer batch (optional)','batchId',[['','None'],...data.batches.map(b=>[b.id,b.name])],existing?.batchId||defaultBatch)}${field('Document type / description','documentType',values.documentType||'')}${field('Recipient / respondent','party',values.party||'','text','maxlength="200"')}${recipientNames(values).length>1?select('Previously stored recipient names','legacyRecipient',[['','Choose only if needed…'],...recipientNames(values).map(value=>[value,value])]):''}${field('Service address','address',values.address||'','text','maxlength="400"')}${field('Service deadline','deadline',values.deadline||batch?.deadline||'','date')}${field('Court','court',values.court||'')}${field('County','county',values.county||'')}${field('State','state',values.state||'')}${field('Plaintiff / petitioner','plaintiff',values.plaintiff||'')}<details class="form-field" ${values.captionDefendant&&!sameParty(values.captionDefendant,values.party)?'open':''}><summary>Different court-caption respondent (optional)</summary>${field('Caption respondent, only if different','captionDefendant',!sameParty(values.captionDefendant,values.party)?values.captionDefendant||'':'')}</details>${field('Received by','receivedBy',values.receivedBy||'')}${field('For','receivedFor',values.receivedFor||'')}${field('Assignment date','assignedOn',values.assignedOn||'','date')}${field('Court date','courtDate',values.courtDate||batch?.courtDate||'','date')}${select('Billing','billing',[['','Not tracked'],['Pending','Pending'],['Invoiced','Invoiced'],['Paid','Paid']],existing?.billing||'')}${field('Invoice reference','invoice',existing?.invoice||'')}${field('Email reference (optional)','emailRef',values.emailRef||batch?.source||'','text','maxlength="300"')}${select('Current status','status',[['Pending','Pending'],['Attempted','Attempted'],['Served','Served'],['Unable','Unable']],existing?.status||'Pending')}</div>${area('Next action / notes','notes',existing?.notes||'','What needs to happen next?')}${submitRow(existing?'Save assignment':'Add assignment')}</form>`);}
function bulkForm(batch){modal(`Paste cases — ${batch.name}`,`<div class="notice">Add one case per line. Format: <span class="mono">CASE NUMBER | PARTY | ADDRESS | YYYY-MM-DD</span>. The last three fields are optional. No case details are guessed from the PDF.</div><form data-form="bulk" data-id="${esc(batch.id)}"><label for="bulkRows">Case list</label><textarea name="rows" id="bulkRows" style="min-height:200px" required placeholder="24-CV-1001 | Example Party | 123 Example St | 2026-12-15\n24-CV-1002 | Another Party | 456 Sample Rd | 2026-12-15"></textarea>${submitRow('Import case list')}</form>`);}
function attemptResultSelect(){return '<label class="form-field" for="fld-outcome">Attempt result<select id="fld-outcome" name="outcome" required><option value="">Choose result…</option>'+[[ 'Unsuccessful',UNSUCCESSFUL_OUTCOMES],['Successful',SUCCESSFUL_OUTCOMES],['Other / existing results',LEGACY_OUTCOMES]].map(([label,values])=>'<optgroup label="'+esc(label)+'">'+values.map(value=>'<option value="'+esc(value)+'">'+esc(value)+'</option>').join('')+'</optgroup>').join('')+'</select></label>';}
function attemptForm(c,existing=null){const defaults=attemptDefaults(c);modal(existing?'Edit service attempt':'Record a service attempt',`<dl class="detail-list"><dt>Case</dt><dd>${esc(caseLabel(c))}</dd><dt>Client</dt><dd>${esc(clientName(c.clientId))}</dd><dt>Intended recipient</dt><dd>${esc(defaults.recipient||'Not entered')}</dd><dt>Court</dt><dd>${esc(c.court||'Not entered')}</dd><dt>Documents</dt><dd>${esc(defaults.documentType||'Not entered')}</dd></dl><form data-form="attempt" data-id="${esc(c.id)}" data-attempt="${esc(existing?.id||'')}"><div class="form-grid">${attemptResultSelect()}${select('Service method','serviceMethod',SERVICE_METHODS)}${field('Date and time (local)','when',new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,16),'datetime-local','required')}${field('Person served / contacted (confirm or clear)','recipient',defaults.recipient,'text','maxlength="200"')}${field('Substitute relationship / capacity','relationship','','text','maxlength="200"')}${field('Manner, reason, or additional details','method','','text','maxlength="300"')}${field('Actual attempt address','attemptAddress',defaults.address,'text','maxlength="400"')}${select('If the local time occurs twice','timeChoice',[['','Choose if applicable'],['earlier','Earlier occurrence'],['later','Later occurrence']])}</div>${select('Attempt notes — quick selection','notePreset',[['','Custom notes / no preset'],...ATTEMPT_NOTE_PRESETS.map(note=>[note,note])])}${area('Attempt notes','notes','','Select a note above and add any details here…')}<p class="hint">Recipient and address are copied from this case for review. Sub service requires the actual substitute’s name and relationship or capacity. Select the result that occurred. Quick notes remain editable, and you can add your own observations.</p><div class="notice warning">Attempt will be marked <strong>not yet entered into the client portal</strong> until you confirm reporting.</div>${existing?'<p class="notice warning">Saving a correction resets portal reporting, reopens the return if needed, and marks saved affidavit drafts outdated.</p>':''}${submitRow(existing?'Save attempt changes':'Save attempt')}</form>`);
  if(existing){const form=document.querySelector('form[data-form="attempt"]');for(const [key,value]of Object.entries({outcome:existing.outcome,serviceMethod:existing.serviceMethod||'',when:existing.localWhen||new Date(Date.parse(existing.when)-new Date(existing.when).getTimezoneOffset()*60000).toISOString().slice(0,16),recipient:existing.recipient||'',relationship:existing.relationship||'',method:existing.serviceMethod?(existing.details??existing.method?.replace(/^(?:Personal service|Sub service|Posting|Certified mail|Other service method)(?: · )?/, '').replace(/(?: · )?Relationship \/ capacity:.*$/, '')??''):existing.method||'',attemptAddress:existing.address??defaults.address,notes:existing.notes||''}))form.elements[key].value=value;}
  const preset=document.querySelector('form[data-form="attempt"]').elements.notePreset;preset.value=notePresetFor(existing?.notes||'');preset.dataset.previous=preset.value;
  $('fld-recipient').dataset.defaultRecipient=defaults.recipient;updateAttemptFields();
}
function updateAttemptFields(event){
  const form=document.querySelector('form[data-form="attempt"]');if(!form)return;
  const {outcome,serviceMethod,recipient,relationship}=form.elements,target=recipient.dataset.defaultRecipient||'';
  if(event?.target===form.elements.notePreset){const preset=form.elements.notePreset;form.elements.notes.value=applyNotePreset(form.elements.notes.value,preset.dataset.previous||'',preset.value);preset.dataset.previous=preset.value;}
  if(event?.target===serviceMethod){
    if((serviceMethod.value&&!isServedOutcome(outcome.value))||(outcomeServiceMethod(outcome.value)&&outcomeServiceMethod(outcome.value)!==serviceMethod.value))outcome.value='Served';
    if(serviceMethod.value==='sub'&&recipient.value===target)recipient.value='';else if(serviceMethod.value==='personal'&&!recipient.value)recipient.value=target;
  }
  if(event?.target===outcome&&outcome.value){
    serviceMethod.value=outcomeServiceMethod(outcome.value);
    if((!isServedOutcome(outcome.value)||serviceMethod.value==='sub')&&recipient.value===target)recipient.value='';
    else if(isServedOutcome(outcome.value)&&serviceMethod.value!=='sub'&&!recipient.value)recipient.value=target;
  }
  const substitute=serviceMethod.value==='sub';
  relationship.closest('.form-field').classList.toggle('hidden',!substitute);relationship.required=substitute;
  recipient.required=['personal','sub'].includes(serviceMethod.value);
}
function caseDetail(c){const attempts=[...(c.attempts||[])].reverse();const portal=findClient(c.clientId);modal(c.caseNumber?`Case ${c.caseNumber}`:caseLabel(c),`<dl class="detail-list"><dt>Client</dt><dd>${esc(clientName(c.clientId))}</dd>${c.portalSource?`<dt>Source job</dt><dd>${esc(c.portalSource.system)} · ${esc(c.portalSource.jobId)}</dd>`:''}<dt>Person to serve</dt><dd>${esc(c.party||'Not entered')}</dd>${c.captionDefendant?`<dt>Caption</dt><dd>${esc(c.captionPlaintiff||c.plaintiff||'')} vs ${esc(c.captionDefendant)}</dd>`:''}${c.caseReferences?.length?`<dt>Case references</dt><dd>${esc(c.caseReferences.join(', '))}</dd>`:''}<dt>Service address</dt><dd>${esc(c.address||'Not entered')}</dd><dt>Deadline</dt><dd>${esc(shortDate(c.deadline))}</dd><dt>Court date</dt><dd>${esc(shortDate(c.courtDate))}</dd><dt>Status</dt><dd>${tag(caseState(c),isClosed(c)?'good':'neutral')}</dd><dt>Court</dt><dd>${esc(c.court||'Not set')}</dd><dt>Assigned</dt><dd>${esc(shortDate(c.assignedOn))}</dd><dt>Printed</dt><dd>${c.printedAt?esc(new Date(c.printedAt).toLocaleString()):'Pending'}</dd><dt>Billing</dt><dd>${esc([c.billing,c.invoice].filter(Boolean).join(' · ')||'Not tracked')}</dd><dt>Next action</dt><dd>${esc(c.notes||'Not specified')}</dd>${c.batchId?`<dt>Batch</dt><dd>${esc(findBatch(c.batchId)?.name||'Unknown batch')}</dd>`:''}</dl><div class="inline-actions"><button class="button primary small" data-action="new-attempt" data-id="${esc(c.id)}" ${c.returnSubmitted?'disabled':''}>+ Record attempt</button><button class="button small" data-action="edit-case" data-id="${esc(c.id)}">Edit case</button>${portal?.url?`<a class="button small" rel="noopener noreferrer" href="${esc(portal.url)}">Open ${esc(portal.system)} portal</a>`:''}<button class="button small ${c.returnSubmitted?'':'subtle'}" data-action="toggle-return" data-id="${esc(c.id)}">${c.returnSubmitted?'Reopen return':'Mark return submitted'}</button>${returnActions(c)}${caseDocument(c)}${!isPcStorage?c.documents?.map((document,index)=>`<button class="button small" data-action="native-packet" data-id="${esc(c.id)}" data-index="${index}">Original document / print packet ${index+1}</button>`).join('')||'':c.documents?.length?'<p class="hint">Original Android attachments remain available in the Android app and its complete backup.</p>':''}${!c.printedAt?`<button class="button small" data-action="mark-printed" data-id="${esc(c.id)}">Mark printed</button>`:''}${c.returnSubmitted?`<button class="button small" data-action="close-case" data-id="${esc(c.id)}">${isClosed(c)?'Reopen case':'Close case'}</button>`:''}</div><h3 style="margin-top:24px">Attempt history</h3>${attempts.length?attempts.map(a=>`<div class="attempt-item"><strong>${esc(a.outcome)}</strong> ${tag(reportingState(a),a.reported?'good':'warning')}<br><small>${esc(formatAttempt(a))}</small><div>${esc([a.method,a.recipient,a.address].filter(Boolean).join(' · '))}</div><div>${esc(a.notes||'No additional notes')}</div><div class="inline-actions"><button class="button small" data-action="edit-attempt" data-id="${esc(c.id)}" data-attempt="${esc(a.id)}">Edit attempt</button><button class="button small danger" data-action="delete-attempt" data-id="${esc(c.id)}" data-attempt="${esc(a.id)}">Delete attempt</button></div>${!a.reported?`<div class="inline-actions">${!a.enteredAt?`<button class="button small" data-action="mark-entered" data-id="${esc(c.id)}" data-attempt="${esc(a.id)}">Mark entered</button>`:''}<button class="button small primary" data-action="mark-reported" data-id="${esc(c.id)}" data-attempt="${esc(a.id)}">Confirm reported</button></div>`:''}</div>`).join(''):`<p class="muted">No attempts recorded.</p>`}`);}
function batchDetail(b){const s=batchStatus(b,data);modal(b.name,`<dl class="detail-list"><dt>Client</dt><dd>${esc(clientName(b.clientId))}</dd><dt>Expected</dt><dd>${s.expected||'Not entered'} cases</dd><dt>Recorded</dt><dd>${s.actual} cases</dd><dt>PDF pages</dt><dd>${b.pdfPages||'Not entered'}${s.pageMismatch?' · mismatch with expected 2 pages/case':''}</dd><dt>Court date</dt><dd>${shortDate(b.courtDate)}</dd><dt>Service deadline</dt><dd>${shortDate(b.deadline)}</dd><dt>Email reference</dt><dd>${esc(b.source||'Not entered')}</dd></dl>${s.countMismatch||s.pageMismatch?`<div class="notice warning">Reconciliation needed: ${s.countMismatch?'the number of cases entered does not match the expected batch count. ':''}${s.pageMismatch?'The PDF page count differs from twice the expected case count.':''}</div>`:`<div class="notice good">Batch count reconciled against entered cases.</div>`}<div class="inline-actions" style="margin:17px 0"><button class="button primary small" data-action="bulk-add" data-id="${esc(b.id)}">Paste case list</button><button class="button small" data-action="add-to-batch" data-id="${esc(b.id)}">Add one case</button><button class="button small subtle" data-action="edit-batch" data-id="${esc(b.id)}">Edit batch</button>${batchDocuments(b)}</div>${b.pdf?.exceptions?.length?describeIssues(b.pdf.exceptions):''}<h3>Cases in this batch</h3>${data.cases.filter(c=>c.batchId===b.id).map(c=>`<div class="attempt-item"><button class="clickable-title" data-action="case-detail" data-id="${esc(c.id)}">${esc(caseLabel(c))}</button> · ${esc(c.party||'No party')} ${tag(caseState(c),isClosed(c)?'good':'neutral')}</div>`).join('')||`<p class="muted">No individual cases have been entered yet.</p>`}`);}
async function saveForm(form){const f=Object.fromEntries(new FormData(form));const type=form.dataset.form;const id=form.dataset.id||'';
  if(type.startsWith('portal-'))return portalUI.submit(type,f,id);
  if(type.startsWith('sync-'))return syncUI.submit(type,f);
  if(type==='intake-text') return reviewIntake(f.sourceText);
  if(type==='restore') return restoreBackup(f);
  if(type==='return-draft') return saveReturnDraft(id,f);
  if(type==='server-profile') return saveServerProfile(f);
  if(type==='pdf-review') return savePdfReview(form,form.mtcsSubmitter||'save');
  const originRecord=type==='case'&&form.dataset.imported==='yes'?caseIntake:null;
  if(!['case','attempt'].includes(type))closeModal();
  if(type==='client') {if(id&&data.cases.some(item=>item.clientId===id&&item.portalSource)&&findClient(id)?.system!==f.system)return toast('Create a separate client account for another platform. Imported jobs stay tied to their original platform.');if(!f.name.trim())return toast('Client name is required');if(!validUrl(f.url))return toast('Portal address must use HTTPS');if(await change(d=>{const item={...findClient(id),id:id||uuid(),name:cleanText(f.name,120),system:cleanText(f.system),account:cleanText(f.account,120),url:cleanText(f.url||(f.system==='ServeManager'?'https://www.servemanager.com/login':''),1000)};const i=d.clients.findIndex(x=>x.id===id);if(i<0)d.clients.push(item);else d.clients[i]=item;}))toast('Client saved');}
  if(type==='batch'){if(findBatch(id)?.clientId!==f.clientId&&data.cases.some(item=>item.batchId===id&&item.batchId))return toast('The client account cannot change after cases are linked.');if(!findClient(f.clientId))return toast('Choose a client first');if(Number(f.expected)<1)return toast('Expected case count must be positive');if(await change(d=>{const item={...findBatch(id),id:id||uuid(),name:cleanText(f.name,120),clientId:f.clientId,expected:Number(f.expected),pdfPages:Number(f.pdfPages)||0,courtDate:f.courtDate||'',deadline:f.deadline||'',source:cleanText(f.source,300),notes:cleanText(f.notes),createdAt:findBatch(id)?.createdAt||isoNow()};const i=d.batches.findIndex(x=>x.id===id);if(i<0)d.batches.push(item);else d.batches[i]=item;}))toast('Batch saved');}
  if(type==='case') {if(caseIntake?.clientId&&caseIntake.clientId!==f.clientId)return toast('The Gmail label is associated with another client. Correct the association before importing.');const existing=findCase(id);if(existing?.clientId!==f.clientId&&(existing?.portalSource||existing?.attempts.length||existing?.packetPages?.length))return toast('The client account cannot change after import, service or document activity.');if(!findClient(f.clientId))return toast('Choose a client first');if(!cleanText(f.caseNumber)&&!existing?.portalSource)return toast('Case number required');if(existing?.packetPages?.length&&existing.batchId!==f.batchId)return toast('This assignment is linked to pages in its original batch.');if(f.batchId && !findBatch(f.batchId))return toast('Batch not found');if(f.batchId && findBatch(f.batchId).clientId!==f.clientId)return toast('Batch client must match case client');if(cleanText(f.caseNumber)&&duplicateCase(existing?.portalSource?{...data,cases:data.cases.filter(item=>!item.portalSource||item.portalSource.jobId===existing.portalSource.jobId)}:data,f.clientId,f.caseNumber,id))return toast('That case number already exists for this client');if(await change(d=>{const old=findCase(id);const item={...old,...unifiedPartyFields(old||{},{party:f.party,plaintiff:f.plaintiff,captionDefendant:f.captionDefendant}),id:id||uuid(),caseNumber:cleanText(f.caseNumber,160),documentType:cleanText(f.documentType,400),court:cleanText(f.court,160),county:cleanText(f.county,120),state:cleanText(f.state,80),plaintiff:cleanText(f.plaintiff,200),captionPlaintiff:cleanText(f.plaintiff,200),captionDefendant:cleanText(f.captionDefendant||f.party,200),receivedBy:cleanText(f.receivedBy,200),receivedFor:cleanText(f.receivedFor,200),servedUpon:cleanText(f.party,300),...(originRecord?{caseIntake:originRecord}:{}),assignedOn:f.assignedOn||'',billing:f.billing,invoice:cleanText(f.invoice,160),closedAt:old?old.closedAt:null,clientId:f.clientId,type:f.type,batchId:f.batchId||'',party:cleanText(f.party,200),address:cleanText(f.address,400),deadline:f.deadline||'',courtDate:f.courtDate||'',emailRef:cleanText(f.emailRef,300),notes:cleanText(f.notes),status:f.status||'Pending',returnSubmitted:old?.returnSubmitted||false,attempts:old?.attempts||[],createdAt:old?.createdAt||isoNow()};const i=d.cases.findIndex(x=>x.id===id);if(i<0)d.cases.push(item);else d.cases[i]=item;})){caseIntake=null;closeModal();toast('Assignment saved');}}
  if(type==='bulk') {try { const rows=parseBulkRows(f.rows);if(!rows.length)throw new Error('No cases entered');const batch=findBatch(id);const seen=new Set();for(const row of rows){const key=row.caseNumber.toLowerCase();if(seen.has(key)||duplicateCase(data,batch.clientId,row.caseNumber))throw new Error('Duplicate case number: '+row.caseNumber);seen.add(key);}if(await change(d=>{for(const row of rows)d.cases.push({id:uuid(),clientId:batch.clientId,batchId:id,caseNumber:cleanText(row.caseNumber,160),party:cleanText(row.party,200),address:cleanText(row.address,400),deadline:row.deadline||batch.deadline||'',courtDate:batch.courtDate||'',type:'Detainer',notes:'',emailRef:batch.source||'',status:'Pending',returnSubmitted:false,closedAt:null,attempts:[],createdAt:isoNow()});}))toast(`${rows.length} case(s) added`);}catch(err){toast(err.message);} }
  if(type==='attempt') {const editId=form.dataset.attempt||'';const c=findCase(id);if(!c)return toast('Case no longer exists');let when,details;try{when=parseAttemptTime(f.when,f.timeChoice);details=attemptDetails(c,f);}catch(error){toast(error.message);return;}if(!editId&&(c.returnSubmitted||isClosed(c)))return toast('Reopen the return before adding attempts.');if(await change(d=>{const item=d.cases.find(x=>x.id===id);const attempt={id:uuid(),when,localWhen:f.when,timeZone:Intl.DateTimeFormat().resolvedOptions().timeZone,...details,reported:false};if(editId)reviseAttempt(item,editId,attempt);else item.attempts.push(attempt);item.status=attemptCaseStatus(item.attempts);})){closeModal();toast(editId?'Attempt updated · client portal needs updating':'Attempt saved · client portal still needs updating');}}
}
async function downloadBackup(){
  const ticket=session;
  await saveChain;
  if(ticket!==session || !ciphertext) return;
  if (isAndroid) return requestPicker('export', ciphertext);
  const url=URL.createObjectURL(new Blob([ciphertext],{type:'application/json'}));
  const link=document.createElement('a');
  link.href=url;
  link.download='MTCS-encrypted-backup-'+localDate()+'.json';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
  toast('Encrypted backup prepared. Check your downloads.');
}

function requestPicker(operation, encrypted){
  if (!backupPort) return toast('The Android backup picker is starting. Try again in a moment.');
  if (pickerSession !== null) return;
  pickerSession=session;
  backupPort.postMessage(JSON.stringify({operation,ciphertext:encrypted,documents:operation==='export'}));
}

function selectBackup(){
  if (isAndroid) requestPicker('restore');
  else $('restoreFile').click();
}

function reviewBackup(raw){
  if(!isVault(raw)) return toast('Choose an MTCS encrypted backup.');
  pendingRestore=raw;
  modal('Restore encrypted backup','<form data-form="restore">'+
    '<p>'+ (isPcStorage?'Restoring replaces the shared PC vault for all connected browsers. Export the current vault first. Android ZIP imports include case records; original encrypted Android attachments remain in the backup and Android app.':'Restoring replaces the vault on this device. Export your current vault first if you need to keep it.')+'</p>'+
    field('Backup passphrase','secret','','password','required minlength="10" autocomplete="off"')+
    '<p><label><input type="checkbox" name="replace" required> I authorize replacing the current vault.</label></p>'+
    submitRow('Verify and restore')+'</form>');
}

async function restoreBackup(form){
  if(restoring || !pendingRestore || form.replace!=='on') return;
  const raw=pendingRestore, ticket=session;
  restoring=true;
  closeModal();
  try {
    await saveChain;
    const current=await readVault();
    validateData(await decryptData(raw,form.secret));
    if(ticket!==session) return;
    const save=writeVault(raw,current);
    saveChain=save.catch(()=>{});
    await save;
    if(ticket!==session) return;
    await syncUI.restored();
    if(isAndroid)sendAndroid({operation:'restore-documents'});
    sendAndroid({operation:'bio-clear'});
    setLocked();
    toast('Encrypted backup restored. Unlock with its passphrase.');
  } catch(error) {
    if(ticket===session) toast(error.message||'Restore failed.');
  } finally {
    restoring=false;
  }
}

async function restoreFile(file){
  if(!file) return;
  if(!isPcStorage&&file.size>MAX_BACKUP) return toast('Backup is larger than 25 MiB.');
  const ticket=session;
  try {
    const raw=isPcStorage?await (await import('/pc/backup-reader.mjs')).readPcBackup(file):await file.text();
    if(ticket===session) reviewBackup(raw);
  } catch(error) {
    if(ticket===session) toast(error.message||'The backup could not be read.');
  }
}

if (isAndroid) window.addEventListener('message',event=>{
  if(backupPort || event.data!=='mtcs-backup-channel' || event.ports.length!==1) return;
  backupPort=event.ports[0];
  sendAndroid({operation:'bio-status'});
  updateReminder();
  backupPort.onmessage=({data:message})=>{
    const {type,value}=JSON.parse(message);
    if(portalUI.receive(type,value))return;
    if(nativeIntake?.receive(type,value))return;
    if(type==='bio-status'){
      biometricStatus=value;
      if(data&&view==='settings')render();
      if(!data)void setVaultMode();
      return;
    }
    if(type==='bio-result'){
      const result=JSON.parse(value);
      if(result.ticket!==session)return;
      if(result.error)return data?toast(result.error):notice(result.error);
      if(result.secret&&!data)void unlockWith(result.secret,true);
      else if(data)toast('Biometric unlock enabled.');
      return;
    }
    if(type==='documents-restored')return toast('Encrypted records and document archive restored.');
    if(type==='documents-restore-error')return toast(value+' Restore the same archive again to recover its documents.');
    if(type==='print-error') return toast(value);
    if(type==='pdf-page') return displayAndroidPage(value);
    const ticket=pickerSession;
    pickerSession=null;
    if(ticket!==session) return;
    if(type==='restore') reviewBackup(value);
    if(type==='intake-document') reviewIntake(value);
    if(type==='exported') toast('Encrypted backup saved.');
    if(type==='error') toast(value);
  };
  void nativeIntake?.checkExternal().catch(()=>{});
});
window.addEventListener('mtcs-lock',setLocked);
async function example(){if(data.cases.length||data.clients.length||data.batches.length)return toast('Examples can only be added to a completely empty vault');await change(d=>{let client=uuid(),batch=uuid();d.clients.push({id:client,name:'Example Law Office (fictional)',system:'ServeManager',account:'Demo account',url:''});d.batches.push({id:batch,name:'Example detainer batch',clientId:client,expected:3,pdfPages:6,deadline:shiftDate(2),courtDate:shiftDate(9),source:'EXAMPLE — not a real email',notes:'Fictional sample only',createdAt:isoNow()});d.cases.push({id:uuid(),clientId:client,batchId:batch,caseNumber:'EXAMPLE-001',party:'Sample Party',address:'Not a real address',deadline:shiftDate(1),courtDate:shiftDate(9),type:'Detainer',notes:'First attempt needed',emailRef:'EXAMPLE',status:'Pending',returnSubmitted:false,closedAt:null,attempts:[],createdAt:isoNow()});d.cases.push({id:uuid(),clientId:client,batchId:batch,caseNumber:'EXAMPLE-002',party:'Another Sample Party',address:'Not a real address',deadline:shiftDate(-1),courtDate:shiftDate(9),type:'Detainer',notes:'Contact client about deadline',emailRef:'EXAMPLE',status:'Attempted',returnSubmitted:false,attempts:[{id:uuid(),when:isoNow(),outcome:'No answer',notes:'Example only',reported:false}],createdAt:isoNow()});});go('dashboard');toast('Fictional examples added');}
function handleAction(button){const action=button.dataset.action,id=button.dataset.id;if(!action)return;
  if(action.startsWith('sync-')){void syncUI.action(action,button).catch(error=>toast(error.message));return;}
  if(action==='toggle-reminder'){const next=!reminderEnabled();localStorage.setItem('mtcs-deadline-reminders',next?'yes':'no');updateReminder(next);render();return;}
  if(action==='bio-enable')return sendAndroid({operation:'bio-enable',ticket:session,secret:passphrase});
  if(action==='bio-clear')return sendAndroid({operation:'bio-clear'});
  if(action==='intake-case')return intakeMenu();
  if(action==='reminder-options')return reminderOptions();
  if(action==='save-reminders')return void saveReminderOptions();
  if(action==='native-scanner')return void nativeIntake?.home().catch(error=>toast(error.message));
  if(action==='native-gmail')return void nativeIntake?.gmail().catch(error=>toast(error.message));
  if(action==='native-packet'){const item=findCase(id);return void nativeIntake?.packet(item.documents[Number(button.dataset.index)]).catch(error=>toast(error.message));}
  if(action==='intake-file')return isAndroid?void nativeIntake.home().catch(error=>toast(error.message)):$('intakeFile').click();
  if(action==='server-profile')return serverProfileForm();
  if(action==='affidavit')return returnDraftForm(findCase(id),true);
  if(action==='return-draft')return returnDraftForm(findCase(id));
  if(action==='return-preview')return showReturnDraft(findCase(id),button.dataset.revision);
  if(action==='print-draft')return printDraft();
  if(action==='gmail-start')return void showGmail(id,button.dataset.retry==='true');
  if(action==='gmail-status')return void showGmail(id);
  if(action==='gmail-scan')return void scanGmail(id);
  if(action==='gmail-attach')return void stageGmail(id,button.dataset.candidate);
  if(action==='gmail-disconnect'){disconnectGmail();closeModal();return toast('Gmail disconnected.');}
  if(action==='pdf-prev'||action==='pdf-next')return loadAndroidPage(action==='pdf-prev'?-1:1);
  if(action==='choose-pdf'){pdfTarget=id;$('batchPdf').click();return;}
  if(action==='review-pdf')return showPdfReview(findBatch(id));
  if(action==='original-pdf')return void showPacket(findBatch(id));
  if(action==='case-packet'){const c=findCase(id);return void showPacket(findBatch(c.batchId),c.packetPages);}
  if(action==='close-modal')return closeModal();if(action==='lock')return setLocked();
  if(action==='new-case')return data.clients.length?caseForm():clientForm();
  if(action==='portal-batch-file')return portalUI.batchFile(id);
  if(action==='portal-import')return portalUI.home(id);if(action==='portal-open')return portalUI.open(id);
  if(action==='new-client')return clientForm();if(action==='edit-client')return clientForm(findClient(id));
  if(action==='new-batch')return data.clients.length?batchForm():clientForm();if(action==='edit-batch')return batchForm(findBatch(id));
  if(action==='case-detail')return caseDetail(findCase(id));if(action==='edit-case')return caseForm(findCase(id));
  if(action==='batch-detail')return batchDetail(findBatch(id));if(action==='add-to-batch')return caseForm(null,id);
  if(action==='bulk-add')return bulkForm(findBatch(id));if(action==='new-attempt')return attemptForm(findCase(id));
  if(action==='edit-attempt'){const item=findCase(id);return attemptForm(item,item.attempts.find(attempt=>attempt.id===button.dataset.attempt));}
  if(action==='delete-attempt'){if(!confirm('Delete this attempt? Saved affidavit drafts will be marked outdated, and a submitted return will reopen.'))return;void change(updated=>removeAttempt(updated.cases.find(item=>item.id===id),button.dataset.attempt)).then(saved=>{if(saved&&data)caseDetail(findCase(id));});return;}
  if(action==='delete-draft'){if(!confirm('Delete this saved draft revision from MTCS?'))return;void change(updated=>{const item=updated.cases.find(item=>item.id===id);item.returnDrafts=item.returnDrafts.filter(draft=>draft.id!==button.dataset.revision);}).then(saved=>{if(saved&&data){const item=findCase(id);if(item.returnDrafts.length)showReturnDraft(item);else caseDetail(item);}});return;}
  if(action==='mark-printed'||action==='close-case'){const c=findCase(id);if(!c)return;const saved=change(d=>{const item=d.cases.find(x=>x.id===id);if(action==='mark-printed')item.printedAt??=isoNow();else if(item.returnSubmitted)item.closedAt=isClosed(item)?null:isoNow();});void saved.then(ok=>{if(ok&&data)caseDetail(findCase(id));});return;}
  if(action==='toggle-return'){const c=findCase(id);if(!c)return;if(!c.returnSubmitted && !needsReturn(c))return toast('Record a final service result before closing out the return');if(!confirm(c.returnSubmitted?'Reopen this return?':'Confirm that the required return/proof has actually been submitted?'))return;closeModal();void change(d=>{const item=d.cases.find(x=>x.id===id);item.returnSubmitted=!c.returnSubmitted;item.closedAt=null;item.returnSubmittedAt=item.returnSubmitted?isoNow():null});return;}
  if(action==='mark-entered'||action==='mark-reported'){if(action==='mark-reported'&&!confirm('Confirm that you reported this attempt to the assigned client account?'))return;void change(d=>{const a=d.cases.find(x=>x.id===id)?.attempts.find(a=>a.id===button.dataset.attempt);if(a)updateReporting(a,action==='mark-entered'?'entered':'confirmed',isoNow());}).then(saved=>{if(saved&&data)caseDetail(findCase(id));});return;}
  if(action==='backup')return void downloadBackup();if(action==='restore')return selectBackup();if(action==='example')return void example();
}
$('vaultForm').addEventListener('submit',unlock);
$('bioUnlock').addEventListener('click',()=>sendAndroid({operation:'bio-unlock',ticket:session}));
$('intakeFile').addEventListener('change',event=>{void readCaseFile(event.target.files?.[0]);event.target.value='';});
$('restoreLocked').addEventListener('click',selectBackup);
$('lockNow').addEventListener('click',setLocked);
$('newCaseTop').addEventListener('click',()=>data.clients.length?caseForm():clientForm());
$('closeDialog').addEventListener('click',closeModal);
$('dialogOverlay').addEventListener('click',e=>{if(e.target===$('dialogOverlay'))closeModal();});
document.addEventListener('click',e=>{const button=e.target.closest('button');if(button?.dataset.action==='close-modal')closeModal();else if(button?.dataset.view && data)go(button.dataset.view);else if(button?.dataset.action && data)handleAction(button);});
document.addEventListener('submit',e=>{if(e.target.matches('form[data-form]')){e.preventDefault();e.target.mtcsSubmitter=e.submitter?.value;void saveForm(e.target);}});
document.addEventListener('input',e=>{if(e.target.id==='caseSearch'){search=e.target.value;const matching=data.cases.filter(c=>caseMatches(c,search,filterClient)&&(filterStatus==='all'||(filterStatus==='open'&&!isClosed(c))||(filterStatus==='closed'&&isClosed(c))||(filterStatus==='due'&&isDueWithin(c))||(filterStatus==='report'&&hasUnreported(c))));$('caseList').innerHTML=caseRows(matching);}});
document.addEventListener('change',e=>{if(e.target.name==='legacyRecipient'&&e.target.value)e.target.form.elements.party.value=e.target.value;if(e.target.form?.dataset.form==='attempt')updateAttemptFields(e);if(e.target.name==='attemptId'&&e.target.form?.elements.affidavit)fillAffidavitAttempt(e.target);if(e.target.id==='statusFilter'){filterStatus=e.target.value;render();}if(e.target.id==='clientFilter'){filterClient=e.target.value;render();}});
const isDueWithin=c=>!c.returnSubmitted&&daysUntil(c.deadline)!==null&&daysUntil(c.deadline)<=3;
$('restoreFile').addEventListener('change',e=>{void restoreFile(e.target.files?.[0]);e.target.value='';});
$('batchPdf').addEventListener('change',e=>{void importBatchPdf(e.target.files?.[0]);e.target.value='';});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeModal();});
setInterval(()=>{if(data && Date.now()-lastTouch>15*60*1000)setLocked();},60*1000);
for(const event of ['pointerdown','keydown'])document.addEventListener(event,()=>{if(data)lastTouch=Date.now();},{passive:true});
if('serviceWorker' in navigator && location.protocol!=='file:' && !location.hostname.includes('appassets.androidplatform.net') && !isPcStorage)navigator.serviceWorker.register('./service-worker.js').catch(()=>{});
void setVaultMode();

async function importBatchPdf(file){
  const id=pdfTarget, ticket=session;
  pdfTarget=null;
  if (!file || !data || !findBatch(id)) return;
  toast('Reading PDF on this computer.');
  try {
    const pdf=await readDetainerPdf(file);
    if(ticket!==session) return;
    if(await change(updated=>stageDetainerPdf(updated,id,pdf)) && data) showPdfReview(findBatch(id));
  } catch(error) {
    if(ticket===session) toast(error.message||'PDF import failed.');
  }
}

const ISSUE_LABELS={
  'duplicate-page':'Identical rendered pages',
  'unassigned-page':'Page needs a case number and side',
  'missing-side':'Missing front or back',
  'duplicate-side':'More than one page for the same side',
  'out-of-order':'Pages are out of order or separated',
  'case-count':'Case count differs from expected',
  'missing-pages':'Fewer pages than expected',
  'extra-pages':'More pages than expected',
};

function describeIssues(issues){
  if(!issues.length) return '<p class="notice good">Page and case counts match.</p>';
  return '<ul class="notice warning">'+issues.map(issue=>{
    const details=issue.pages ? ' · Pages '+issue.pages.join(', ') : ' · '+issue.found+' of '+issue.expected;
    return '<li>'+esc(ISSUE_LABELS[issue.kind]+details)+'</li>';
  }).join('')+'</ul>';
}

function showPdfReview(batch){
  if(!batch?.pdf || batch.pdf.reviewedAt) return;
  const rows=batch.pdf.pages;
  const {packets,issues}=reconcilePages(rows,batch.expected);
  const cards=rows.map(page=>{
    const key=page.page;
    const options=[['','Choose side'],['front','Front'],['back','Back']];
    return '<fieldset class="attempt-item"><legend>Page '+key+' · '+esc(page.method)+'</legend><div class="form-grid">'
      +field('Case number','number-'+key,page.caseNumber,'text','maxlength="80"')
      +select('Side','side-'+key,options,page.side)
      +field('Recipient','party-'+key,page.party,'text','maxlength="200"')
      +field('Service address','address-'+key,page.address,'text','maxlength="400"')
      +'</div><label><input type="checkbox" name="ignore-'+key+'" '+(page.ignored?'checked':'')+'> Exclude this page</label>'
      +(page.text?'<details><summary>Extracted text</summary><p class="pdf-text">'+esc(page.text)+'</p></details>':'')
      +'</fieldset>';
  }).join('');
  modal('Review detainer pages',
    '<p>'+esc(batch.pdf.filename)+' · '+packets.length+' pairs identified · '+batch.expected+' expected.</p>'
    +describeIssues(issues)
    +'<form data-form="pdf-review" data-id="'+esc(batch.id)+'">'+cards+
    '<p><label><input type="checkbox" name="approved"> I reviewed the page pairs and any exceptions.</label></p>'
    +'<div class="form-actions"><button class="button" name="reviewAction" value="save">Save review progress</button>'
    +'<button class="button primary" name="reviewAction" value="confirm">Create or link cases</button></div></form>');
}

async function savePdfReview(form,action){
  const id=form.dataset.id;
  const batch=findBatch(id), fields=new FormData(form);
  if(!batch?.pdf || batch.pdf.reviewedAt) return;
  if(action==='confirm' && !fields.has('approved')) return toast('Review the page pairs and authorize creating cases first.');
  const rows=batch.pdf.pages.map(page=>({
    ...page, caseNumber:cleanText(fields.get('number-'+page.page),80),
    side:fields.get('side-'+page.page)||'',ignored:fields.has('ignore-'+page.page),
    party:cleanText(fields.get('party-'+page.page),200),address:cleanText(fields.get('address-'+page.page),400),
  }));
  const saved=await change(updated=>{
    const current=updated.batches.find(item=>item.id===id);
    if(!current?.pdf || current.pdf.reviewedAt) throw new Error('This PDF was already reviewed.');
    if(action==='confirm') confirmDetainerReview(updated,id,rows,isoNow());
    else current.pdf.pages=rows;
  });
  if(!saved || !data) return;
  if(action==='confirm') {
    batchDetail(findBatch(id));
    toast('Reviewed cases and their document pages were saved.');
  } else showPdfReview(findBatch(id));
}

function batchDocuments(batch){
  if(isPcStorage)return '';
  if(!batch.pdf && isAndroid) return '';
  if(!batch.pdf) return '<button class="button small" data-action="choose-pdf" data-id="'+esc(batch.id)+'">Attach PDF</button>'
    +'<button class="button small" data-action="gmail-start" data-id="'+esc(batch.id)+'">Gmail intake</button>';
  return '<button class="button small" data-action="original-pdf" data-id="'+esc(batch.id)+'">View original PDF</button>'
    +(batch.pdf.reviewedAt||isAndroid?'':'<button class="button small primary" data-action="review-pdf" data-id="'+esc(batch.id)+'">Review PDF pages</button>');
}

function caseDocument(item){
  if(isPcStorage)return '';
  return item.packetPages?.length
    ? '<button class="button small" data-action="case-packet" data-id="'+esc(item.id)+'">'+(isAndroid?'View case packet':'Open print packet')+'</button>' : '';
}

async function showPacket(batch,pages){
  const ticket=session;
  if(!batch?.pdf) return;
  if(isAndroid) return showAndroidPdf(batch,pages);
  try {
    const blob=await packetPdf(batch.pdf,pages);
    if(ticket!==session) return;
    clearPdfUrl();
    const url=URL.createObjectURL(blob);
    modal(pages?'Case print packet':'Original batch PDF',
      '<p>'+esc(batch.pdf.filename)+'</p><p>Open in the browser PDF viewer to inspect or print.</p>'
      +'<a class="button primary" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">Open PDF viewer</a>');
    pdfUrl=url;
  } catch(error) {
    if(ticket===session) toast(error.message||'PDF could not be opened.');
  }
}

function clearPdfUrl(){
  if(pdfUrl) URL.revokeObjectURL(pdfUrl);
  pdfUrl=null;
  if(nativePdf){
    nativePdf=null;
    backupPort?.postMessage(JSON.stringify({operation:'forget-pdf'}));
  }
}

async function gmailApi(action,candidate){
  const response=await fetch('/api/gmail/'+action+(candidate?'?candidate='+encodeURIComponent(candidate):''),{
    method:'POST',headers:gmailCapability?{Authorization:'MTCS '+gmailCapability}:{},
    ...(action==='disconnect'?{keepalive:true}:{}),
  });
  if(!response.ok) throw new Error(await response.text()||'Gmail request failed.');
  return action==='attachment'?response:response.json();
}

async function showGmail(id,start=false){
  const ticket=session;
  if(isAndroid || (id&&(!findBatch(id)||findBatch(id).pdf))) return;
  try{
    if(start || !gmailCapability){
      const connection=await gmailApi('start');
      if(ticket!==session) return;
      gmailCapability=connection.capability;
      modal('Gmail intake','<p>Authorize read-only access to '+esc(connection.mailbox)+'</p>'
        +'<div class="inline-actions"><a class="button primary" href="'+esc(connection.authorize)
        +'" target="_blank" rel="noopener noreferrer">Authorize with Google</a>'
        +'<button class="button" data-action="gmail-status" data-id="'+esc(id)+'">Check connection</button></div>');
      return;
    }
    const status=await gmailApi('status');
    if(ticket!==session) return;
    if(status.error) throw new Error(status.error);
    if(!status.connected) return toast('Finish Google authorization in the other tab, then check again.');
    modal('Gmail intake','<p>'+esc(status.mailbox)+'</p>'
      +'<div class="inline-actions"><button class="button primary" data-action="gmail-scan" data-id="'+esc(id)
      +'">Scan assignment label</button><button class="button" data-action="gmail-disconnect">Disconnect</button></div>');
  }catch(error){
    if(ticket===session) modal('Gmail intake','<p class="notice warning">'+esc(error.message||'Gmail connection failed.')+'</p>'
      +'<button class="button" data-action="gmail-start" data-retry="true" data-id="'+esc(id)+'">Try another authorization</button>');
  }
}

async function scanGmail(id){
  const ticket=session;
  toast('Scanning the authorized Gmail assignment label.');
  try{
    const result=await gmailApi(id?'scan':'scan-cases');
    if(ticket!==session) return;
    const known=new Set((id?data.batches.map(batch=>batch.pdf?.intake):data.cases.map(item=>item.caseIntake))
      .filter(Boolean).map(item=>item.messageId+' '+item.attachmentId));
    const entries=result.items.filter(item=>!known.has(item.messageId+' '+item.attachmentId));
    modal(id?'Review Gmail attachments':'Review Gmail cases',
      (id?'<p>Selected client account: '+esc(clientName(findBatch(id).clientId))+'</p>':'<p>Choose an email or PDF to fill a case draft.</p>')
      +(result.limited?'<p class="notice warning">This scan reached its result limit. Use a narrower assignment label.</p>':'')
      +(entries.length?entries.map(item=>'<div class="attempt-item"><strong>'+esc(item.filename)+'</strong><br><small>'
        +esc(item.sender)+' · '+esc(new Date(item.date).toLocaleDateString())+'</small><div><button class="button small"'
        +' data-action="gmail-attach" data-id="'+esc(id)+'" data-candidate="'+esc(item.candidateId)+'">'+(id?'Stage attachment for review':'Find case fields')+'</button></div></div>').join('')
        :'<p>No new supported email items found in the assignment label.</p>'));
  }catch(error){
    if(ticket===session) toast(error.message||'Gmail scan failed.');
  }
}

async function stageGmail(id,candidate){
  const ticket=session;
  toast('Downloading and reading the selected Gmail attachment.');
  try{
    const response=await gmailApi('attachment',candidate);
    const encoded=response.headers.get('X-MTCS-Intake').replace(/-/g,'+').replace(/_/g,'/');
    const metadata=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(encoded),character=>character.charCodeAt(0))));
    const {filename,...intake}=metadata;
    if(!id&&response.headers.get('Content-Type')?.startsWith('text/plain')){
      const text=await response.text();
      if(ticket===session)reviewIntake(text,{...intake,filename});
      return;
    }
    const file=new File([await response.blob()],filename,{type:'application/pdf'});
    const pdf=await readDetainerPdf(file);
    if(ticket!==session) return;
    if(!id)return reviewIntake(pdf.pages.map(page=>page.text).join('\n'),{...intake,filename});
    if(await change(updated=>stageDetainerPdf(updated,id,{...pdf,intake})) && data) showPdfReview(findBatch(id));
  }catch(error){
    if(ticket===session) toast(error.message||'Gmail attachment could not be staged.');
  }
}

function disconnectGmail(){
  if(gmailCapability) void gmailApi('disconnect').catch(()=>{});
  gmailCapability=null;
}
window.addEventListener('pagehide',disconnectGmail);

function serverProfileForm(){
  const profile=data.serverProfile||{};
  modal('Process server details','<form data-form="server-profile"><div class="form-grid">'
    +field('Process server name','name',profile.name,'text','maxlength="200"')
    +field('Process server address','address',profile.address,'text','maxlength="400"')
    +field('Agency or business','agency',profile.agency,'text','maxlength="200"')
    +field('Phone','phone',profile.phone,'tel','maxlength="80"')
    +'</div>'+submitRow('Save details')+'</form>');
}

async function saveServerProfile(form){
  if(await change(updated=>{
    updated.serverProfile={name:cleanText(form.name,200),address:cleanText(form.address,400),agency:cleanText(form.agency,200),phone:cleanText(form.phone,80)};
  })){
    closeModal();
    toast('Process server details saved.');
  }
}

function returnDraftForm(item,affidavit=false){
  if(!item.attempts.length) return toast('Record an attempt before generating a service document.');
  const prior=item.returnDrafts?.slice().reverse().find(revision=>Boolean(revision.affidavit)===affidavit&&!revision.stale);
  const defaults=affidavitDefaults(item,data.serverProfile||{});
  const source=defaults.attempts.at(-1);
  const matchingPrior=!affidavit||prior?.attempt.id===defaults.attemptId?prior:undefined;
  const attempts=defaults.attempts.map(attempt=>[attempt.id,formatAttempt(attempt)+' · '+attempt.outcome]);
  modal(affidavit?'Review generated affidavit':'Prepare return draft',
    '<form data-form="return-draft" data-id="'+esc(item.id)+'">'
    +'<p class="muted">Verify the facts against the case record and use the form required by the court.</p>'
    +(affidavit?'<input type="hidden" name="affidavit" value="yes"><p>'+esc(item.caseNumber)
      +' · '+esc(item.party||'Recipient pending')+'</p>':'')
    +'<div class="form-grid">'+select('Attempt this document attests to','attemptId',attempts,
      affidavit?defaults.attemptId:prior?.attempt.id||defaults.attemptId)
    +field('Court','court',defaults.court||prior?.court,'text','required maxlength="200"')
    +(affidavit?field('County','county',prior?.universal?.county??item.county)
      +field('State','state',prior?.universal?.state??item.state)
      +field('Court date','courtDate',prior?.universal?.courtDate??item.courtDate,'date')
      +field('Plaintiff / petitioner','plaintiff',prior?.universal?.plaintiff??item.captionPlaintiff??item.plaintiff)
      +(!sameParty(prior?.universal?.respondent??item.captionDefendant??item.party,prior?.universal?.servedUpon??item.servedUpon??item.party)?field('Different court-caption respondent','respondent',prior?.universal?.respondent??item.captionDefendant??item.party):'<input type="hidden" name="respondent" value="">')
      +field('Received by','receivedBy',prior?.universal?.receivedBy??item.receivedBy)
      +field('For','receivedFor',prior?.universal?.receivedFor??item.receivedFor)
      +field('Recipient / respondent','servedUpon',prior?.universal?.servedUpon??item.servedUpon??item.party):'')
    +field('Recipient or person contacted','recipient',matchingPrior?.recipient??(affidavit?source.recipient:''),'text','maxlength="200"')
    +field('Manner of service or reason unserved','method',matchingPrior?.method??(affidavit?source.method:''),'text','required maxlength="300"')
    +(affidavit?field('Documents','documents',prior?.documents||defaults.documents,'text','maxlength="400"')
      +field('Service address','address',matchingPrior?.address??source.address??defaults.address,'text','maxlength="400"'):'')
    +field('Process server name','server',defaults.server||prior?.server,'text','required maxlength="200"')
    +field('Process server address','serverAddress',defaults.serverAddress||prior?.serverAddress,'text','maxlength="400"')
    +area('Additional statement of facts','statement',matchingPrior?.statement||'')
    +'</div><p><label><input type="checkbox" name="notary" '+((prior?.notary??affidavit)?'checked':'')+'> Include notary signature and commission fields</label></p>'
    +(affidavit?'<h3>Recorded attempts included in the affidavit</h3>'+attemptNarrative(defaults.attempts):'')
    +'<p><label><input type="checkbox" name="verified" required> I verified the selected attempt and the facts above.</label></p>'
    +submitRow(affidavit?'Save affidavit draft':'Save draft revision')+'</form>');
}

function fillAffidavitAttempt(selection){
  const item=findCase(selection.form.dataset.id);
  const source=item?.attempts.find(attempt=>attempt.id===selection.value);
  if(!source) return;
  selection.form.elements.recipient.value=source.recipient||'';
  selection.form.elements.method.value=source.method||'';
  selection.form.elements.address.value=source.address??item.address??'';
}

async function saveReturnDraft(id,form){
  if(form.verified!=='on' || !cleanText(form.court) || !cleanText(form.method) || !cleanText(form.server)) {
    return toast('Enter the court, manner or reason, and process server name, then verify the facts.');
  }
  const saved=await change(updated=>{
    const item=updated.cases.find(candidate=>candidate.id===id);
    const attempt=item?.attempts.find(entry=>entry.id===form.attemptId);
    if(!attempt) throw new Error('Choose a current recorded attempt.');
    const affidavit=form.affidavit==='yes';
    if(affidavit && isServedOutcome(attempt.outcome) && !cleanText(form.recipient)) {
      throw new Error('Enter the person actually served.');
    }
    const recorded=affidavitDefaults(item).attempts;
    (item.returnDrafts??=[]).push({
      id:uuid(), savedAt:isoNow(), caseNumber:item.caseNumber, party:item.party,
      address:affidavit?cleanText(form.address,400):item.address, type:item.type, attempt:{...attempt},
      ...(affidavit?{affidavit:true,documents:cleanText(form.documents,400),recordedAttempts:recorded,
        universal:{...Object.fromEntries(['county','state','courtDate','plaintiff','respondent','receivedBy','receivedFor','servedUpon']
          .map(key=>[key,cleanText(key==='respondent'?form.respondent||form.servedUpon:form[key],300)])),agency:updated.serverProfile?.agency||'',phone:updated.serverProfile?.phone||''}}:{}),
      court:cleanText(form.court,200),
      recipient:cleanText(form.recipient,200), method:cleanText(form.method,300),
      server:cleanText(form.server,200),serverAddress:cleanText(form.serverAddress,400),
      notary:form.notary==='on',statement:cleanText(form.statement),
    });
  });
  if(saved && data) showReturnDraft(findCase(id));
}

function formatAttempt(attempt){
  return attempt.localWhen ? attempt.localWhen.replace('T',' ')+' '+(attempt.timeZone||'')
    +' ('+attempt.when+')' : new Date(attempt.when).toLocaleString();
}

function returnActions(item){
  return '<button class="button small" data-action="affidavit" data-id="'+esc(item.id)+'">Generate affidavit</button>'
    +(item.attempts.length?'<button class="button small" data-action="return-draft" data-id="'+esc(item.id)+'">Prepare return draft</button>':'')
    +(item.returnDrafts?.length?'<button class="button small" data-action="return-preview" data-id="'+esc(item.id)+'">Saved service documents</button>':'');
}

function attemptNarrative(attempts){
  return '<ol class="affidavit-attempts">'+attempts.map(attempt=>'<li><strong>'+esc(formatAttempt(attempt))
    +'</strong> · '+esc(attempt.outcome)
    +([attempt.recipient,attempt.method,attempt.address].some(Boolean)
      ?'<div>'+esc([attempt.recipient,attempt.method,attempt.address].filter(Boolean).join(' · '))+'</div>':'')
    +(attempt.notes?'<div class="return-statement">'+esc(attempt.notes)+'</div>':'')+'</li>').join('')+'</ol>';
}

function showReturnDraft(item,revision){
  const draft=revision?item.returnDrafts?.find(entry=>entry.id===revision):item.returnDrafts?.at(-1);
  if(!draft) return;
  const pair=(label,value)=>String(value??'').trim()?'<dt>'+esc(label)+'</dt><dd>'+esc(value)+'</dd>':'';
  const title=draft.affidavit?affidavitTitle(draft.attempt)+' · Draft':'Return of service draft';
  const body=draft.universal?universalAffidavit(draft):'<h1>'+esc(title)+'</h1>'
    +(draft.affidavit?'<p>I, '+esc(draft.server)+', state under oath that the facts recorded below are true to the best of my knowledge.</p>':'')
    +'<dl class="detail-list">'
    +pair('Court',draft.court)+pair('Case number',draft.caseNumber)+pair('Assignment',draft.type)
    +(draft.documents?pair('Documents',draft.documents):'')
    +pair('Party',draft.party||'')+pair('Service address',draft.address||'')
    +pair('Attempt date and time',formatAttempt(draft.attempt))+pair('Recorded outcome',draft.attempt.outcome)
    +pair('Recipient or person contacted',draft.recipient)+pair('Manner or reason',draft.method)
    +pair('Process server',draft.server)+pair('Process server address',draft.serverAddress)
    +'</dl>'+(draft.statement?'<p class="return-statement">'+esc(draft.statement)+'</p>':'')
    +(draft.affidavit?'<h2>Recorded attempts</h2>'+attemptNarrative(draft.recordedAttempts):'')
    +'<div class="signature-block"><p>Process server signature _____________________ Date ____________</p>'
    +(draft.notary?'<p>Sworn to or affirmed before me on ____________ by _____________________.</p><p>Notary signature _____________________</p><p>Commission expires ____________ Seal ____________</p>':'')
    +'</div>';
  modal(draft.affidavit?'Affidavit draft revisions':'Return draft revisions',(draft.stale?'<p class="notice warning">This draft predates an attempt correction or deletion. Generate a new draft before printing.</p>':'')+body+'<div class="inline-actions">'
    +'<button class="button primary" data-action="print-draft" '+(draft.stale?'disabled':'')+'>Print or save PDF</button>'
    +'<button class="button" data-action="'+(draft.affidavit?'affidavit':'return-draft')+'" data-id="'+esc(item.id)+'">Revise draft</button></div>'
    +'<h3>Saved revisions</h3><ul>'+[...item.returnDrafts].reverse().map(entry=>'<li><button class="button small" data-action="return-preview" data-id="'
      +esc(item.id)+'" data-revision="'+esc(entry.id)+'">'+esc(new Date(entry.savedAt).toLocaleString())+'</button> <button class="button small danger" data-action="delete-draft" data-id="'+esc(item.id)+'" data-revision="'+esc(entry.id)+'">Delete draft</button></li>').join('')+'</ul>');
  $('printSheet').innerHTML=body;
}

function printDraft(){
  if(!$('printSheet').textContent) return;
  if(isAndroid){
    if(!backupPort) return toast('Android printing is starting. Try again.');
    backupPort.postMessage(JSON.stringify({operation:'print-draft',document:$('printSheet').innerHTML}));
  }else window.print();
}

function showAndroidPdf(batch,pages){
  if(!backupPort) return toast('The Android document viewer is starting. Try again.');
  modal(pages?'Case packet':'Original batch PDF','<p>'+esc(batch.pdf.filename)+'</p>'
    +'<div class="inline-actions"><button class="button small" type="button" data-action="pdf-prev">Previous</button>'
    +'<button class="button small" type="button" data-action="pdf-next">Next</button></div>'
    +'<p id="pdf-page-label" role="status"></p><div id="pdf-page-image"></div>');
  nativePdf={pdf:batch.pdf,pages:pages||batch.pdf.pages.map(page=>page.page),position:0,request:0};
  loadAndroidPage(0,true);
}

function loadAndroidPage(delta,includeOriginal=false){
  if(!nativePdf) return;
  const position=nativePdf.position+delta;
  if(position<0 || position>=nativePdf.pages.length) return;
  nativePdf.position=position;
  nativePdf.request=++pageRequest;
  $('pdf-page-label').textContent='Loading page '+(position+1)+' of '+nativePdf.pages.length;
  backupPort.postMessage(JSON.stringify({
    operation:'pdf-page', request:nativePdf.request, source:nativePdf.pdf.sha256,
    page:nativePdf.pages[position], ...(includeOriginal?{original:nativePdf.pdf.original}:{}),
  }));
}

function displayAndroidPage(value){
  const result=JSON.parse(value);
  if(!nativePdf || nativePdf.request!==result.request || !$('pdf-page-label')) return;
  $('pdf-page-label').textContent='Page '+(nativePdf.position+1)+' of '+nativePdf.pages.length;
  const target=$('pdf-page-image');
  target.replaceChildren();
  if(!result.image) {
    target.textContent='Android could not render this PDF page. Open the original in the Windows companion.';
    return;
  }
  const image=document.createElement('img');
  image.alt='Scanned PDF page '+nativePdf.pages[nativePdf.position];
  image.src='data:image/jpeg;base64,'+result.image;
  image.style.maxWidth='100%';
  target.append(image);
}

const reminderEnabled=()=>localStorage.getItem('mtcs-deadline-reminders')==='yes';

function updateReminder(ask=false){
  if(!isAndroid || !backupPort || !data) return;
  const wake=data.reminderOptions?nextReminder(data):reminderEnabled()?nextReminder({...data,reminderOptions:{...DEFAULT_REMINDERS,enabled:true}}):0;
  backupPort.postMessage(JSON.stringify({operation:'reminder',when:wake,ask}));
}

function reminderOptions(){
  const options={...DEFAULT_REMINDERS,...data.reminderOptions};
  modal('Work reminders','<form id="work-reminders">'+Object.entries({enabled:'Enable work reminders',documents:'Unreviewed documents',court:'Upcoming court dates',deadlines:'Service deadlines',attempts:'Unreported service attempts',returns:'Incomplete returns'}).map(([name,label])=>'<p><label><input type="checkbox" name="'+name+'" '+(options[name]?'checked':'')+'> '+label+'</label></p>').join('')+field('Reminder hour (local, 0–23)','hour',options.hour,'number','min="0" max="23"')+'<p class="hint">Reminders contain no case details. Android may delay delivery; schedules are refreshed when you unlock or change records.</p><button type="button" class="button primary" data-action="save-reminders">Save reminders</button></form>');
}
async function saveReminderOptions(){
  const form=document.getElementById('work-reminders');const options={hour:Math.max(0,Math.min(23,Number(form.elements.hour.value)||0))};
  for(const name of ['enabled','documents','court','deadlines','attempts','returns'])options[name]=form.elements[name].checked;
  if(await change(data=>{data.reminderOptions=options;})){updateReminder(true);closeModal();toast('Work reminders saved.');}
}

function sendAndroid(message){
  if(!backupPort)return false;
  backupPort.postMessage(JSON.stringify(message));
  return true;
}

function biometricSetting(){
  if(biometricStatus==='enabled') return '<button class="button" data-action="bio-clear">Disable biometric unlock</button>';
  if(biometricStatus==='available') return '<button class="button" data-action="bio-enable">Enable biometric unlock</button>';
  return '';
}

function intakeMenu(){
  if(!data.clients.length)return clientForm();
  if(isPcStorage)return modal('Text intake','<p>Paste case or email text, or choose a text file. Scan document pages in Android MTCS.</p><button class="button" data-action="intake-file">Choose text file</button><form data-form="intake-text">'+area('Paste case or email text','sourceText')+submitRow('Find case fields')+'</form>');
  modal('Scan case','<div class="inline-actions"><button class="button" data-action="intake-file">Choose document</button>'
    +(isAndroid?'<button class="button" data-action="native-scanner">Document Scanner (offline OCR)</button><button class="button" data-action="native-gmail">Gmail Intake</button>':'<button class="button" data-action="gmail-start">Scan Gmail assignment label</button>')
    +'</div><form data-form="intake-text">'+area('Paste case or email text','sourceText')+submitRow('Find case fields')+'</form>');
}

function reviewIntake(text,originRecord=null){
  if(!data) return;
  const {suggested,conflicts}=extractCaseFields(text);
  if(!Object.keys(suggested).length){
    return toast('No labeled case fields found. Try text from the document or email.');
  }
  caseIntake=originRecord;
  caseForm(null,'',{...suggested,clientId:originRecord?.clientId||'',emailRef:originRecord?.filename||originRecord?.messageId||''});
  if(conflicts.length)toast('Conflicting values were left blank. Check the original.');
}

async function readCaseFile(file){
  if(!file)return;
  const ticket=session;
  try{
    let text;
    if(/\.pdf$/i.test(file.name)||file.type==='application/pdf'){
      const pdf=await readDetainerPdf(file);
      text=pdf.pages.map(page=>page.text).join('\n');
    }else if(/\.eml$/i.test(file.name)||['image/jpeg','image/png'].includes(file.type)){
      const mime=/\.eml$/i.test(file.name)?'message/rfc822':file.type;
      const response=await fetch('/api/document',{method:'POST',headers:{'Content-Type':mime},body:file});
      if(!response.ok)throw new Error(await response.text());
      text=(await response.json()).text;
    }else{
      if(file.size>120000)throw new Error('Choose a text email or document under 120 KB.');
      text=await file.text();
    }
    if(ticket===session)reviewIntake(text);
  }catch(error){
    if(ticket===session)toast(error.message||'The document could not be scanned.');
  }
}

function universalAffidavit(draft){
  const u=draft.universal;
  const served=isServedOutcome(draft.attempt.outcome);
  const cell=(label,value)=>String(value??'').trim()?'<div><strong>'+esc(label)+'</strong> <span>'+esc(value)+'</span></div>':'';
  const row=(...cells)=>cells.some(Boolean)?'<div class="affidavit-row">'+cells.join('')+'</div>':'';
  return '<article class="universal-affidavit">'
    +'<h1>'+esc(affidavitTitle(draft.attempt))+'</h1>'
    +'<div class="affidavit-caption">'
    +row(cell('Case:',draft.caseNumber),cell('Court:',draft.court),cell('County:',u.county),cell('Court Date:',u.courtDate?shortDate(u.courtDate):''))
    +row(cell('State:',u.state))
    +row(cell('Plaintiff / Petitioner:',u.plaintiff),cell('Defendant / Respondent:',u.respondent))
    +row(cell('Received by:',u.receivedBy),cell('For:',u.receivedFor))
    +(!sameParty(u.servedUpon,u.respondent)?row(cell('To be served upon:',u.servedUpon)):'')+'</div>'
    +'<p>I, <strong>'+esc(draft.server)+'</strong>, being duly sworn, state that I am over 18 years of age and am not a party to this action. '
    +(served?'I state that I was authorized to serve the documents described below and made service as stated below.'
      :'I attempted service as described below. The result of the selected attempt is recorded below.')+'</p>'
    +'<div class="affidavit-facts">'
    +cell('Recipient Name / Address:',[draft.recipient,draft.address].filter(Boolean).join(' / '))
    +cell(served?'Manner of Service:':'Manner or Reason:',draft.method)
    +cell('Documents:',draft.documents)
    +cell('Date / Time:',formatAttempt(draft.attempt))
    +cell('Recorded Outcome:',draft.attempt.outcome)
    +'</div>'+(draft.statement?'<p class="return-statement">'+esc(draft.statement)+'</p>':'')
    +'<div class="affidavit-signatures signature-block"><div>'
    +'<p class="affidavit-signline">Process server signature <span>Date</span></p><strong>'+esc(draft.server)+'</strong>'
    +[u.agency,draft.serverAddress,u.phone].filter(Boolean).map(line=>'<div class="return-statement">'+esc(line)+'</div>').join('')
    +'</div>'+(draft.notary?'<div><p>Subscribed and sworn to before me by the affiant.</p>'
      +'<p class="affidavit-signline">Notary Public</p><p class="affidavit-signline">Date <span>Commission Expires</span></p></div>':'')+'</div>'
    +(draft.recordedAttempts.length>1?'<section class="affidavit-history"><h2>Recorded attempts</h2>'+attemptNarrative(draft.recordedAttempts)+'</section>'
      :draft.attempt.notes?'<p class="return-statement"><strong>Attempt notes:</strong> '+esc(draft.attempt.notes)+'</p>':'')
    +'</article>';
}

setInterval(()=>{if(!isPcStorage)return;if(data&&!activeModal)void syncUI.tick();else if(!data&&!unlocking&&!restoring)void setVaultMode();},15000);
window.addEventListener('online',()=>{if(data)void syncUI.unlocked();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&data)void syncUI.unlocked();});
