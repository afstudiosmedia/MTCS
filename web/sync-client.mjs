import {emptyData,validateData} from './model.mjs';
import {encryptData,decryptData} from './vault.mjs';
import {mergeVault,sharedVault,sameVault} from './sync-merge.mjs';
export function pcAddress(value){const url=new URL(String(value).trim());if(url.protocol!=='https:'||!['','443','8443'].includes(url.port)||!url.hostname.endsWith('.ts.net')||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw new Error('Enter the private HTTPS phone address shown by MTCS on your PC.');return url.origin;}
export function syncTransport(address,token='',fetcher=fetch){
 const origin=pcAddress(address);
 const request=async(path,method='GET',body)=>{
  const response=await fetcher(origin+'/api/sync/'+path,{method,credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(method==='PUT'?60_000:15_000),headers:{...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  let result;try{result=await response.json();}catch{throw new Error('The PC did not return an MTCS sync response.');}
  if(!response.ok){const error=new Error(result.error||'The PC could not synchronize.');error.status=response.status;throw error;}return result;
 };
 return {pair:(password,name)=>request('pair','POST',{password,name}),read:()=>request('vault'),write:(encrypted,expectedRevision)=>request('vault','PUT',{encrypted,expectedRevision}),disconnect:()=>request('disconnect','POST',{})};
}
export async function synchronizeSnapshot({base,local,transport,passphrase,resolutions={},reviewedRevision,canCommit=()=>true}){
 for(let attempt=0;attempt<3;attempt++){
  const remote=await transport.read();let there=emptyData();
  if(remote.encrypted){try{there=await decryptData(remote.encrypted,passphrase);}catch{throw new Error('The shared vault passphrase does not unlock the PC vault. Reconnect with the PC vault’s passphrase.');}validateData(there);}
  const choices=reviewedRevision===undefined||reviewedRevision===remote.revision?resolutions:{};
  const merged=mergeVault(base||emptyData(),local,there,choices);validateData(merged.value);
  if(merged.conflicts.length)return {...merged,revision:remote.revision};
  if(!canCommit())throw new Error('Synchronization paused. Your local records are retained.');
  if(!sameVault(merged.value,there)||!remote.encrypted){
   const encrypted=await encryptData(sharedVault(merged.value),passphrase);
   if(!canCommit())throw new Error('Synchronization paused. Your local records are retained.');
   try{const saved=await transport.write(encrypted,remote.revision);remote.revision=saved.revision;}catch(error){if(error.status===409)continue;throw error;}
  }
  return {value:merged.value,conflicts:[],revision:remote.revision,syncedAt:new Date().toISOString()};
 }
 throw new Error('The PC vault kept changing. Your local records are retained; try Sync now again.');
}
