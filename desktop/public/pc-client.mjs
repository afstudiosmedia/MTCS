const session=await fetch('/api/pc/session',{cache:'no-store'}).then(r=>r.json());
if(!session.authenticated)location.replace('/pc/login');
const signOut=async()=>{
 if(!confirm('Sign out of this PC connection? Saved records remain encrypted on the PC.'))return;
 try{const response=await fetch('/api/pc/logout',{method:'POST',headers:{'Content-Type':'application/json','X-MTCS-CSRF':session.csrf},body:'{}'});if(response.ok||response.status===401){window.dispatchEvent(new Event('mtcs-lock'));location.replace('/pc/login');}else throw new Error();}
 catch{alert('The PC could not be reached. Lock the vault and close this tab.');}
};
const button=()=>{const node=document.createElement('button');node.type='button';node.className='button subtle';node.textContent='Sign out of PC';node.addEventListener('click',signOut);return node;};
document.querySelector('.vault-card').append(button());
// Reuse the existing lock control's space on small screens.
const headerButton=document.getElementById('lockNow');headerButton.title='Lock the encrypted vault';
const pill=document.querySelector('.local-pill');if(pill)pill.textContent='● Shared PC vault';
const target=document.querySelector('.content-wrap');const banner=document.createElement('div');banner.className='notice';
const line=document.createElement('div');line.style.cssText='display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap';
const description=document.createElement('strong');description.textContent=session.local?'Shared PC vault':'Connected to your PC';line.append(description,button());banner.append(line);
const hint=document.createElement('p');hint.textContent='Updates arrive automatically while this vault is unlocked.';hint.style.marginBottom='0';banner.append(hint);
if(session.local){const details=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Phone access';summary.style.cssText='cursor:pointer;margin-top:12px';details.append(summary);
 const label=document.createElement('p');if(session.remoteOrigin){const link=document.createElement('a');link.href=session.remoteOrigin;link.textContent=session.remoteOrigin;link.style.overflowWrap='anywhere';label.append(link);}else label.textContent='Run Enable Phone Access.cmd on your PC, then refresh this page.';
 details.append(label);banner.append(details);
}
target.prepend(banner);
document.getElementById('intakeFile').accept='.txt,text/plain';
document.getElementById('restoreFile').accept='.json,.zip,application/json,application/zip';
// A hosted vault must not fall back to a stale service-worker copy.
if('serviceWorker'in navigator){for(const registration of await navigator.serviceWorker.getRegistrations())await registration.unregister();}
if('caches'in window){for(const key of await caches.keys())if(key.startsWith('mtcs-static-'))await caches.delete(key);}

window.addEventListener('pagehide',()=>window.dispatchEvent(new Event('mtcs-lock')));
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
