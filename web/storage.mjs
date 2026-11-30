import { STORAGE_KEY } from './vault.mjs';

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
  const db = await openDatabase();
  const current = await new Promise((resolve, reject) => {
    const request = db.transaction('vault').objectStore('vault').get(STORAGE_KEY);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return current ?? localStorage.getItem(STORAGE_KEY);
}

export async function writeVault(encrypted, expected) {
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
