import { STORAGE_KEY } from './vault.mjs';

export const isPcStorage = typeof document !== 'undefined' && document.querySelector('meta[name="mtcs-storage"]')?.content === 'pc';
let pcSession;
async function pcRequest(method='GET',body){
  if(!pcSession){const session=await fetch('/api/pc/session',{cache:'no-store'});if(!session.ok)throw new Error('The PC connection is unavailable.');pcSession=await session.json();}
  const response=await fetch('/api/pc/vault',{method,cache:'no-store',headers:{'Content-Type':'application/json','X-MTCS-CSRF':pcSession.csrf||''},...(body?{body:JSON.stringify(body)}:{})});
  if(response.status===401){location.replace('/pc/login');throw new Error('Sign in to the PC client again.');}
  const result=await response.json();if(!response.ok)throw new Error(result.error||'The PC could not save this change.');return result;
}
async function expectedRevision(encrypted){
  if(encrypted===null)return null;
  const bytes=new TextEncoder().encode(encrypted);
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
}

let database;

function openDatabase() {
  if (!database) {
    database = new Promise((resolve, reject) => {
      const request = indexedDB.open('mtcs', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('vault');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    }).catch(error => {
      database = undefined;
      throw error;
    });
  }
  return database;
}

export async function readVault() {
  if(isPcStorage)return (await pcRequest()).encrypted;
  const db = await openDatabase();
  const current = await new Promise((resolve, reject) => {
    const request = db.transaction('vault').objectStore('vault').get(STORAGE_KEY);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return current ?? localStorage.getItem(STORAGE_KEY);
}

export async function writeVault(encrypted, expected) {
  if(isPcStorage){await pcRequest('PUT',{encrypted,expectedRevision:await expectedRevision(expected)});return;}
  const db = await openDatabase();
  const legacy = localStorage.getItem(STORAGE_KEY);
  await new Promise((resolve, reject) => {
    const tx = db.transaction('vault', 'readwrite');
    const store = tx.objectStore('vault');
    const request = store.get(STORAGE_KEY);
    let conflict = false;
    request.onsuccess = () => {
      if ((request.result ?? legacy) !== expected) {
        conflict = true;
        tx.abort();
      } else {
        store.put(encrypted, STORAGE_KEY);
      }
    };
    tx.oncomplete = resolve;
    tx.onabort = () => reject(conflict
      ? new Error('Vault changed in another window. Lock and unlock before retrying.')
      : new Error('The encrypted vault could not be saved.'));
  });
  try { localStorage.removeItem(STORAGE_KEY); } catch { /* Committed vault remains authoritative. */ }
}

// The sync configuration and merge baseline are encrypted by the unlocked vault passphrase.
export async function readSyncSecret(){
  const db=await openDatabase();return new Promise((resolve,reject)=>{const request=db.transaction('vault').objectStore('vault').get('mtcs-sync-v1');request.onsuccess=()=>resolve(request.result||null);request.onerror=()=>reject(request.error);});
}
export async function writeSyncSecret(encrypted){
  const db=await openDatabase();return new Promise((resolve,reject)=>{const tx=db.transaction('vault','readwrite'),store=tx.objectStore('vault');if(encrypted===null)store.delete('mtcs-sync-v1');else store.put(encrypted,'mtcs-sync-v1');tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||new Error('Sync settings could not be saved.'));});
}
