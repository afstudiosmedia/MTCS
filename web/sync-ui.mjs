import {encryptData,decryptData} from './vault.mjs';
import {readSyncSecret,writeSyncSecret} from './storage.mjs';
import {pcAddress,syncTransport,synchronizeSnapshot} from './sync-client.mjs';
import {sharedVault,sameVault,mergeVault} from './sync-merge.mjs';

export function createSyncUI({isAndroid,isPcStorage,getState,queue,apply,modal,closeModal,toast,esc,field,select}){
 let config=null,status='Not connected',busy=false,timer,conflicts=null,dirty=false,connectionEpoch=0,pairing=false;
 const update=message=>{status=message;for(const node of document.querySelectorAll('[data-sync-status]'))node.textContent=message;if(isAndroid){const pill=document.querySelector('.local-pill'),caption=document.querySelector('.topbar-title .eyebrow');if(pill)pill.textContent=config?'● '+message:'● Offline ready';if(caption)caption.textContent=config?message:'FIELD OPERATIONS';}};
 const valid=ticket=>{const state=getState();return state.data&&state.session===ticket;};
 const persist=async(ticket,epoch=connectionEpoch)=>{if(!valid(ticket)||epoch!==connectionEpoch)return;const encrypted=await encryptData(config,getState().passphrase);if(valid(ticket)&&epoch===connectionEpoch)await writeSyncSecret(encrypted);};
 const schedule=(delay=1500)=>{clearTimeout(timer);if(config)timer=setTimeout(()=>void run(false),delay);};
 async function run(manual=false,resolutions={},reviewedRevision){
  if(isPcStorage)return refreshPc(manual);
  if(!isAndroid||!config)return;if(busy||pairing){schedule(1500);return;}
  const state=getState();if(!state.data||state.activeModal){if(config)schedule(5000);return;}
  if(navigator.onLine===false&&!manual){update('PC offline · local records saved');schedule(60_000);return;}
  busy=true;dirty=false;update('Synchronizing…');const ticket=state.session,epoch=connectionEpoch;const current=()=>valid(ticket)&&epoch===connectionEpoch;let again=false;
  try{
   const local=getState().data,snapshotCipher=getState().ciphertext,transport=syncTransport(config.address,config.token);
   // Network work stays outside the local-save queue so an unreachable PC cannot block attempts.
   const result=await synchronizeSnapshot({base:config.base,local,transport,passphrase:config.sharedPassphrase||getState().passphrase,resolutions,reviewedRevision,canCommit:()=>current()&&!getState().activeModal&&getState().ciphertext===snapshotCipher});
   if(!current())return;
   if(result.conflicts.length){conflicts=result;update('Review sync conflicts');if(manual)showConflicts();return;}
   await queue(async()=>{
    if(!current()||getState().activeModal)return;
    const latest=getState().data,late=mergeVault(local,latest,result.value);
    if(late.conflicts.length){conflicts={...late,revision:result.revision};update('Review sync conflicts');return;}
    if(!sameVault(latest,late.value)){if(!await apply(late.value,ticket))return;}
    if(!current())return;again=!sameVault(late.value,result.value);config.base=sharedVault(result.value);config.lastSync=result.syncedAt;conflicts=null;await persist(ticket,epoch);if(!current())return;update(again?'Changes saved · waiting to sync':'Up to date');if(manual)toast(again?'Local changes kept. Finishing synchronization…':'Synchronization complete. Both copies are updated.');
   });
  }catch(error){
   if(current()){update(error.message?.startsWith('Synchronization paused')?'Changes saved · waiting to sync':error.status===401?'Reconnect this device':error.name==='TypeError'||error.name==='TimeoutError'||error.name==='AbortError'?'PC offline · local records saved':'Sync needs attention');if(manual)toast(error.message||'PC unavailable. Your local records are saved.');}
  }finally{busy=false;if(valid(ticket)&&config&&!pairing)schedule(epoch!==connectionEpoch||again||dirty?1500:60_000);}
 }

 let pcBusy=false;
 async function refreshPc(manual=false){
  const state=getState();if(!isPcStorage||pcBusy||!state.data||state.activeModal)return;pcBusy=true;const ticket=state.session;
  try{await queue(async()=>{
   if(!valid(ticket)||getState().activeModal)return;
   const {readVault}=await import('./storage.mjs');const encrypted=await readVault();if(!valid(ticket)||!encrypted||encrypted===getState().ciphertext)return;
   const next=await decryptData(encrypted,getState().passphrase);
   if(valid(ticket)&&!getState().activeModal)await apply(next,ticket,{alreadySaved:encrypted});
  });if(manual)toast('PC vault refreshed.');}catch(error){if(manual&&valid(ticket))toast(error.message||'The PC vault could not be refreshed.');}finally{pcBusy=false;}
 }
 function panel(){
  if(!isAndroid&&!isPcStorage)return '';
  return '<section class="panel"><div class="panel-head"><h3>Synchronization</h3></div><div class="panel-content"><p data-sync-status>'+esc(isPcStorage?'Phone updates appear automatically while this vault is unlocked.':status)+'</p><p class="hint">'+(isAndroid?'Keep a local copy for offline work. New changes synchronize when your PC is reachable.':'This PC vault works without internet. Start MTCS locally, and phone changes synchronize when the devices can connect.')+'</p><button class="button" data-action="sync-settings">'+(isPcStorage?'Sync settings / devices':'Connect / synchronization settings')+'</button></div></section>';
 }
 function conflictTitle(item){
  const parts=item.path.split('/').slice(1).map(part=>{let value=part;try{value=decodeURIComponent(part);}catch{}return value.replaceAll('~1','/').replaceAll('~0','~');});
  const data=getState().data,kind=parts[0],record=data?.[kind]?.find?.(entry=>entry.id===parts[1])||[item.local,item.pc].find(value=>value&&typeof value==='object'&&!Array.isArray(value));
  const names={address:'Service address',notes:'Notes',party:'Recipient / respondent',status:'Case status',returnSubmitted:'Return submission',closedAt:'Case closure',outcome:'Attempt result',reported:'Portal reporting',recipient:'Person served / contacted',method:'Service details',when:'Attempt time',serviceMethod:'Service method',relationship:'Substitute relationship',deadline:'Service deadline',courtDate:'Court date',court:'Court',name:'Name'};
  const label=kind==='cases'?'Case '+(record?.caseNumber||'record'):kind==='clients'?'Client '+(record?.name||'record'):kind==='batches'?'Batch '+(record?.name||'record'):'Shared information';
  const field=parts.length>2?(names[parts.at(-1)]||parts.at(-1).replace(/([A-Z])/g,' $1')):'Record deletion / changes';
  return label+' · '+field;
 }
 function showConflicts(){
  if(!conflicts)return;const rows=conflicts.conflicts;
  modal('Review sync conflicts','<p>The same information changed on both devices. Choose the value to keep for each item. Neither saved copy is replaced until all choices are made.</p><form data-form="sync-resolve">'+rows.map((item,index)=>'<fieldset class="attempt-item"><legend>'+esc(conflictTitle(item))+'</legend><p><strong>This device:</strong> '+esc(item.localDeleted?'Deleted':typeof item.local==='object'?JSON.stringify(item.local):String(item.local??''))+'</p><p><strong>PC:</strong> '+esc(item.pcDeleted?'Deleted':typeof item.pc==='object'?JSON.stringify(item.pc):String(item.pc??''))+'</p>'+select('Keep','choice'+index,[['','Choose…'],['local','This device'],['pc','PC']],'','required')+'</fieldset>').join('')+'<div class="form-actions"><button type="button" class="button" data-action="close-modal">Later</button><button class="button primary" type="submit">Apply choices and synchronize</button></div></form>');
 }
 async function open(){
  if(isPcStorage){
   try{const session=await fetch('/api/pc/session',{cache:'no-store'}).then(r=>r.json());if(!session.authenticated)throw new Error('Sign in to the PC client again.');const response=await fetch('/api/pc/devices',{cache:'no-store'});if(!response.ok)throw new Error('Paired devices could not be loaded.');const result=await response.json();
    modal('Synchronization / paired devices','<p>Android MTCS keeps its own encrypted offline copy. On your phone, open Security & backup → Synchronization and connect to '+esc(session.remoteOrigin||'the phone address from Enable Phone Access.cmd')+'.</p><button class="button" data-action="sync-now">Refresh PC vault</button><h3>Paired Android devices</h3>'+(result.devices?.length?result.devices.map(device=>'<div class="attempt-item"><strong>'+esc(device.name)+'</strong><p>'+esc(device.createdAt)+'</p><button class="button danger" data-action="sync-revoke" data-id="'+esc(device.id)+'">Remove device</button></div>').join(''):'<p>No devices paired yet.</p>'));
   }catch(error){toast(error.message||'The PC connection is unavailable.');}return;
  }
  if(!isAndroid)return;
  modal('Synchronization','<p data-sync-status>'+esc(status)+'</p>'+(config?'<p>PC: '+esc(config.address)+'</p><p>Last sync: '+esc(config.lastSync?new Date(config.lastSync).toLocaleString():'Not yet')+'</p><div class="inline-actions"><button class="button primary" data-action="sync-now">Sync now</button>'+(conflicts?'<button class="button" data-action="sync-review">Review conflicts</button>':'')+'<button class="button" data-action="sync-disconnect">Disconnect</button></div><h3>Reconnect / change settings</h3>':'')+'<form data-form="sync-connect">'+field('Private PC phone address','address',config?.address||'','url','required placeholder="https://your-pc.your-network.ts.net:8443"')+field('PC login password','password','','password','required autocomplete="current-password"')+field('Shared PC vault passphrase (blank if same as this device)','sharedPassphrase','','password','autocomplete="off"')+'<p class="hint">Initial sync combines the records on both devices. Conflicting edits require your review. Credentials and the merge history are encrypted on this device. Scanned originals remain in Android storage.</p><div class="form-actions"><button class="button primary" type="submit">Connect and synchronize</button></div></form>');
 }
 async function submit(type,form){
  const ticket=getState().session;if(type==='sync-connect'){
   if(pairing)return;pairing=true;const epoch=++connectionEpoch;
   try{
    const address=pcAddress(form.address),paired=await syncTransport(address).pair(form.password,'Android MTCS');if(!valid(ticket)||epoch!==connectionEpoch)return;
    const previous=config?.address===address?config:null;
    if(previous?.token)void syncTransport(previous.address,previous.token).disconnect().catch(()=>{});
    config={address,token:paired.token,deviceId:paired.id,sharedPassphrase:form.sharedPassphrase||'',base:previous?.base||null,lastSync:previous?.lastSync||null};await persist(ticket,epoch);if(!valid(ticket)||epoch!==connectionEpoch)return;closeModal();pairing=false;await run(true);
   }catch(error){if(valid(ticket))toast(error.message||'The PC could not be reached. Your local records are retained.');}finally{pairing=false;if(valid(ticket)&&config)schedule(1500);}return;
  }
  if(type==='sync-resolve'&&conflicts){const choices={};for(const [index,item]of conflicts.conflicts.entries()){if(!['local','pc'].includes(form['choice'+index]))return toast('Choose a value for every conflict.');choices[item.path]=form['choice'+index];}const revision=conflicts.revision;closeModal();await run(true,choices,revision);}
 }
 async function action(name,button){
  if(name==='sync-settings')return open();
  if(name==='sync-now'){closeModal();return run(true);}
  if(name==='sync-review')return showConflicts();
  if(name==='sync-revoke'){
   if(!confirm('Remove this device’s permission to synchronize? Its local encrypted records remain on that device.'))return;
   const session=await fetch('/api/pc/session',{cache:'no-store'}).then(r=>r.json());const response=await fetch('/api/pc/devices',{method:'POST',headers:{'Content-Type':'application/json','X-MTCS-CSRF':session.csrf},body:JSON.stringify({id:button.dataset.id})});if(response.ok)return open();return toast('The device could not be removed.');
  }
  if(name==='sync-disconnect'){
   if(!confirm('Disconnect synchronization? Local case records will be kept.'))return;
   connectionEpoch++;if(config)void syncTransport(config.address,config.token).disconnect().catch(()=>{});config=null;conflicts=null;clearTimeout(timer);await writeSyncSecret(null);closeModal();update('Not connected');toast('Disconnected. Local records retained.');
  }
 }
 return {panel,open,action,submit,tick:()=>run(false),restored:async()=>{connectionEpoch++;config=null;conflicts=null;clearTimeout(timer);await writeSyncSecret(null);update('Reconnect after restoring this vault');},changed:()=>{if(config){dirty=true;update('Changes saved · waiting to sync');schedule();}},locked:()=>{connectionEpoch++;clearTimeout(timer);config=null;conflicts=null;update('Not connected');},unlocked:async()=>{
  const ticket=getState().session;if(isPcStorage)return void refreshPc();if(!isAndroid)return;if(config){schedule(500);return;}
  try{const encrypted=await readSyncSecret();if(encrypted){const loaded=await decryptData(encrypted,getState().passphrase);if(!valid(ticket))return;config=loaded;update('Checking PC connection…');schedule(500);}}catch{if(valid(ticket))update('Reconnect after restoring this vault');}
 }};
}
