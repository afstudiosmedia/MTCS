import {attemptCaseStatus} from './model.mjs';
// Three-way record merge. No clock-based winner and no network or storage side effects.
const absent=Symbol('absent');
export const DEVICE_FIELDS=['nativeImports','pendingNativeJobs','pendingDocumentDeletes','nativeDocumentKey'];
const plain=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const normalized=value=>value===absent?'!absent':JSON.stringify(value,(_,v)=>plain(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
const equal=(a,b)=>normalized(a)===normalized(b);
const copy=value=>value===absent?absent:structuredClone(value);
export function sharedVault(data){const out=structuredClone(data);for(const key of DEVICE_FIELDS)delete out[key];return out;}
export function localVault(shared,current){const out=structuredClone(shared);for(const key of DEVICE_FIELDS)if(Object.hasOwn(current,key))out[key]=structuredClone(current[key]);return out;}
const keyed=value=>Array.isArray(value)&&value.every(item=>plain(item)&&typeof item.id==='string'&&item.id)&&new Set(value.map(item=>item.id)).size===value.length;
export function mergeVault(base,local,remote,resolutions={}){
 const conflicts=[];
 const merge=(before,here,there,path)=>{
  if(equal(here,there))return copy(here);
  if(equal(here,before))return copy(there);
  if(equal(there,before))return copy(here);
  if(plain(here)&&plain(there)&&(plain(before)||before===absent)){
   const out={},original=before===absent?{}:before;
   for(const key of new Set([...Object.keys(original),...Object.keys(here),...Object.keys(there)])){
    // Avoid prototype mutation from imported data keys.
    if(['__proto__','constructor','prototype'].includes(key))throw new Error('Unsupported data key in synchronization.');
    if(path===''&&key==='updatedAt'){out[key]=[here[key],there[key]].filter(x=>typeof x==='string').sort().at(-1)||new Date().toISOString();continue;}
    const value=merge(Object.hasOwn(original,key)?original[key]:absent,Object.hasOwn(here,key)?here[key]:absent,Object.hasOwn(there,key)?there[key]:absent,path+'/'+key.replaceAll('~','~0').replaceAll('/','~1'));
    if(value!==absent)out[key]=value;
   }
   return out;
  }
  if(keyed(here)&&keyed(there)&&(keyed(before)||before===absent)){
   const original=before===absent?[]:before;
   const maps=[original,here,there].map(list=>new Map(list.map(item=>[item.id,item]))),out=[];
   for(const id of new Set([...original,...here,...there].map(item=>item.id))){
    const value=merge(...maps.map(map=>map.has(id)?map.get(id):absent),path+'/'+encodeURIComponent(id));if(value!==absent)out.push(value);
   }
   return out;
  }
  const choice=resolutions[path];if(choice==='local')return copy(here);if(choice==='pc')return copy(there);
  conflicts.push({path,local:here===absent?null:copy(here),pc:there===absent?null:copy(there),localDeleted:here===absent,pcDeleted:there===absent});
  return copy(here);
 };
 const value=merge(sharedVault(base),sharedVault(local),sharedVault(remote),'');
 // Reopen return work when independently merged attempt histories change its facts.
 for(const item of value.cases||[]){const here=local.cases?.find(c=>c.id===item.id),there=remote.cases?.find(c=>c.id===item.id);
  if(here&&there&&(!equal(item.attempts,here.attempts)||!equal(item.attempts,there.attempts))){item.status=attemptCaseStatus(item.attempts);item.returnSubmitted=false;item.closedAt=null;delete item.returnSubmittedAt;for(const draft of item.returnDrafts||[])draft.stale=true;}
 }
 return {value,conflicts};
}
export const sameVault=(a,b)=>{const left=sharedVault(a),right=sharedVault(b);delete left.updatedAt;delete right.updatedAt;return equal(left,right);};
