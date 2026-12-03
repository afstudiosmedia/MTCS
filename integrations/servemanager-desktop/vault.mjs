/** Zero-backend encrypted local vault. Backups contain ciphertext and a PBKDF2 salt. */
export const STORAGE_KEY = 'mtcs-vault-v1';
const enc = new TextEncoder();
const dec = new TextDecoder();
const toB64 = bytes => { let raw=''; for(let i=0;i<bytes.length;i+=8192) raw+=String.fromCharCode(...bytes.subarray(i,i+8192)); return btoa(raw); };
const fromB64 = value => Uint8Array.from(atob(value),ch=>ch.charCodeAt(0));
export const uuid = () => typeof crypto.randomUUID==='function' ? crypto.randomUUID() :
  [...crypto.getRandomValues(new Uint8Array(16))].map(x=>x.toString(16).padStart(2,'0')).join('');
export const cryptoReady = () => !!(globalThis.crypto?.subtle && globalThis.crypto.getRandomValues);
export const deriveKey = async (password,salt) => {
  if (typeof password!=='string'||password.length<10) throw new Error('Use a passphrase of at least 10 characters');
  const material=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:350000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
};
export const encryptData = async (data,password,saltBytes) => {
  if(!cryptoReady()) throw new Error('Secure browser encryption is unavailable. Use localhost or HTTPS.');
  const salt=saltBytes||crypto.getRandomValues(new Uint8Array(16));
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const key=await deriveKey(password,salt);
  const bytes=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,enc.encode(JSON.stringify(data))));
  return JSON.stringify({format:'mtcs-vault-v1',iterations:350000,salt:toB64(salt),iv:toB64(iv),ciphertext:toB64(bytes)});
};
export const decryptData = async (vault,password) => {
  if(!cryptoReady()) throw new Error('Secure browser encryption is unavailable. Use localhost or HTTPS.');
  const item=typeof vault==='string'?JSON.parse(vault):vault;
  if(item?.format!=='mtcs-vault-v1'||item.iterations!==350000)throw new Error('Unsupported vault format');
  const salt=fromB64(item.salt),iv=fromB64(item.iv),data=fromB64(item.ciphertext);
  if(salt.length!==16||iv.length!==12||data.length<16)throw new Error('Invalid encrypted vault');
  const key=await deriveKey(password,salt);
  try { return JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv},key,data))); }
  catch { throw new Error('Incorrect passphrase or damaged backup'); }
};
export const isVault = value => {try{return JSON.parse(value).format==='mtcs-vault-v1'}catch{return false}};
