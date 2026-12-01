import {readFile,writeFile,rename,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {randomBytes,createHash} from 'node:crypto';
import {PcError,MAX_VAULT} from './pc-store.mjs';
const android='https://appassets.androidplatform.net',hash=value=>createHash('sha256').update(value).digest('hex');
export function createSyncApi({directory,store,clock=Date.now}){
 let serial=Promise.resolve(),attempts=0,until=0;
 const queued=action=>{const operation=serial.then(action);serial=operation.catch(()=>{});return operation;};
 const load=async()=>{try{return JSON.parse(await readFile(join(directory,'sync-devices.json'),'utf8'));}catch(error){if(error.code==='ENOENT')return [];throw error;}};
 const save=async devices=>{await mkdir(directory,{recursive:true,mode:0o700});const p=join(directory,'sync-devices.json'),temp=p+'.'+randomBytes(8).toString('hex')+'.tmp';await writeFile(temp,JSON.stringify(devices),{mode:0o600});await rename(temp,p);};
 return {
  cors:request=>{
   const origin=request.headers.get('origin');if(origin!==android)throw new PcError(403,'Synchronization requires the MTCS Android app.');
   return {'Access-Control-Allow-Origin':android,'Vary':'Origin','Access-Control-Allow-Methods':'GET, POST, PUT, OPTIONS','Access-Control-Allow-Headers':'Authorization, Content-Type','Access-Control-Max-Age':'600'};
  },
  pair:body=>queued(async()=>{
   if(until>clock()&&attempts>=8)throw new PcError(429,'Too many pairing attempts. Wait 15 minutes.');
   if(!await store.verifyPassword(body.password)){if(until<=clock()){attempts=0;until=clock()+15*60*1000;}attempts++;throw new PcError(401,'Incorrect PC login password.');}
   attempts=0;until=0;const devices=await load();if(devices.length>=16)throw new PcError(409,'Remove an old paired device on the PC before adding another.');
   const token=randomBytes(32).toString('base64url'),id=randomBytes(16).toString('hex');devices.push({id,name:String(body.name||'Android MTCS').trim().slice(0,80),hash:hash(token),createdAt:new Date(clock()).toISOString()});await save(devices);return {token,id};
  }),
  authorize:async request=>{
   const token=request.headers.get('authorization')?.replace(/^Bearer /,'');
   if(!token||!/^[A-Za-z0-9_-]{43}$/.test(token))throw new PcError(401,'This device is not paired. Connect it again from Synchronization.');
   const device=(await load()).find(entry=>entry.hash===hash(token));if(!device)throw new PcError(401,'This device is not paired. Connect it again from Synchronization.');return device;
  },
  list:async()=> (await load()).map(({hash,...device})=>device),
  revoke:id=>queued(async()=>{const devices=await load();await save(devices.filter(device=>device.id!==id));return {ok:true};}),
  maxBody:MAX_VAULT+16384,
 };
}
