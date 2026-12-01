import {readFile,mkdir,open,rename,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash,randomBytes,scrypt as derive,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
const scrypt=promisify(derive);
export const MAX_VAULT=25*1024*1024;
export const revision=encrypted=>encrypted===null?null:createHash('sha256').update(encrypted).digest('hex');
export class PcError extends Error{constructor(status,message){super(message);this.status=status;}}
const load=async path=>{try{return await readFile(path,'utf8');}catch(error){if(error.code==='ENOENT')return null;throw error;}};
export function validateEncryptedVault(value){
 if(typeof value!=='string'||Buffer.byteLength(value)>MAX_VAULT)throw new PcError(413,'Encrypted vault exceeds 25 MiB.');
 let parsed;try{parsed=JSON.parse(value);}catch{throw new PcError(400,'Choose an MTCS encrypted vault.');}
 const b64=(v,max)=>typeof v==='string'&&v.length<=max&&/^[A-Za-z0-9+/]+={0,2}$/.test(v)&&v.length%4===0;
 if(parsed?.format!=='mtcs-vault-v1'||parsed.iterations!==350000||!b64(parsed.salt,24)||Buffer.from(parsed.salt,'base64').length!==16||!b64(parsed.iv,16)||Buffer.from(parsed.iv,'base64').length!==12||!b64(parsed.ciphertext,MAX_VAULT)||Buffer.from(parsed.ciphertext,'base64').length<16)throw new PcError(400,'Choose an MTCS encrypted vault.');
 return value;
}
export function createPcStore(directory){
 let queue=Promise.resolve();
 const serial=action=>{const result=queue.then(action);queue=result.catch(()=>{});return result;};
 const write=async(name,text)=>{
  await mkdir(directory,{recursive:true,mode:0o700});const target=join(directory,name),temp=target+'.'+randomBytes(8).toString('hex')+'.tmp';
  try{const file=await open(temp,'wx',0o600);try{await file.writeFile(text);await file.sync();}finally{await file.close();}await rename(temp,target);}finally{await unlink(temp).catch(()=>{});}
 };
 const account=async()=>{const text=await load(join(directory,'account.json'));return text===null?null:JSON.parse(text);};
 const readVault=async()=>{await queue;const encrypted=await load(join(directory,'vault.json'));return {encrypted,revision:revision(encrypted)};};
 return {
  configured:async()=>!!await account(),
  setup:password=>serial(async()=>{
   if(await account())throw new PcError(409,'The PC login is already configured.');
   if(typeof password!=='string'||password.length<12||password.length>256)throw new PcError(400,'Use a PC login password of 12–256 characters.');
   const salt=randomBytes(32),hash=await scrypt(password,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024});
   await write('account.json',JSON.stringify({version:1,salt:salt.toString('base64'),hash:hash.toString('base64')}));
  }),
  verifyPassword:async password=>{
   const saved=await account();if(!saved||typeof password!=='string'||password.length>256)return false;
   const hash=await scrypt(password,Buffer.from(saved.salt,'base64'),64,{N:32768,r:8,p:1,maxmem:64*1024*1024});
   const expected=Buffer.from(saved.hash,'base64');return hash.length===expected.length&&timingSafeEqual(hash,expected);
  },
  readVault,
  writeVault:(encrypted,expected)=>serial(async()=>{
   validateEncryptedVault(encrypted);
   if(expected!==null&&(typeof expected!=='string'||!/^[a-f0-9]{64}$/.test(expected)))throw new PcError(400,'The expected vault revision is missing. Reload MTCS.');
   const current=await load(join(directory,'vault.json'));
   if(revision(current)!==expected)throw new PcError(409,'The PC vault changed in another window or device. Lock and unlock MTCS, then retry. Your saved records were retained.');
   // Retain the immediately previous encrypted vault for local recovery.
   if(current!==null)await write('vault.previous.json',current);
   await write('vault.json',encrypted);return {revision:revision(encrypted)};
  }),
 };
}
