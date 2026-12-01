import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {join} from 'node:path';
const directory=process.env.MTCS_PC_DATA||join(process.env.LOCALAPPDATA||process.cwd(),'MTCS-PC');
const executable=join(process.env.ProgramFiles||'C:\\Program Files','Tailscale','tailscale.exe');
const command=existsSync(executable)?executable:'tailscale';
const runJson=args=>{const result=spawnSync(command,args,{encoding:'utf8',windowsHide:true});if(result.error||result.status!==0)throw new Error('Open Tailscale on this PC and sign in, then run this setup again.');return JSON.parse(result.stdout);};
try{
 if(!existsSync(join(directory,'account.json')))throw new Error('Run Start MTCS.cmd and create your PC login before enabling phone access.');
 const status=runJson(['status','--json']);const dns=status.Self?.DNSName?.replace(/\.$/,'');
 if(status.BackendState!=='Running'||!dns||!dns.endsWith('.ts.net')||!/^[a-zA-Z0-9.-]+$/.test(dns))throw new Error('Connect this PC to Tailscale first.');
 const config=runJson(['serve','status','--json'])||{},key=dns+':8443';
 const proxy=config.Web?.[key]?.Handlers?.['/']?.Proxy;
 const configured=!!config.TCP?.['8443']||!!config.Web?.[key];
 if(config.AllowFunnel?.[key])throw new Error('Port 8443 is already configured for public access. MTCS will not change it. Use a different private MTCS port after reviewing the existing setup.');
 if(configured&&proxy!=='http://127.0.0.1:4180')throw new Error('Tailscale port 8443 is already used by another service. MTCS left that service unchanged.');
 const disabling=process.argv.includes('--disable');
 if(!disabling||configured){
  const result=spawnSync(command,disabling?['serve','--https=8443','off']:['serve','--bg','--https=8443','http://127.0.0.1:4180'],{stdio:'inherit',windowsHide:false});
  if(result.error||result.status!==0)throw new Error('Tailscale did not finish. Follow any setup link it displayed, then run this command again.');
 }
 await mkdir(directory,{recursive:true,mode:0o700});let saved={};try{saved=JSON.parse(await readFile(join(directory,'pc-config.json'),'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
 if(disabling)delete saved.remoteOrigin;else saved.remoteOrigin='https://'+key;
 const path=join(directory,'pc-config.json'),temp=path+'.tmp';await writeFile(temp,JSON.stringify(saved),{mode:0o600});await rename(temp,path);
 if(disabling)console.log('\nMTCS phone access disabled. Local PC access remains available.');
 else console.log('\nPHONE ADDRESS: https://'+key+'\nConnect Tailscale on your phone and open this address in its browser.\nUse your PC login password, then your vault passphrase.\nRefresh the MTCS page on your PC to see the phone address there.\nMTCS must remain running, and the PC must be awake.');
}catch(error){console.error(error.message||'Phone setup could not finish.');process.exitCode=1;}
