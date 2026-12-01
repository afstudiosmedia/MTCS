import {mkdir,writeFile,unlink} from 'node:fs/promises';
import {join,resolve} from 'node:path';
const directory=join(process.env.APPDATA||'','Microsoft','Windows','Start Menu','Programs','Startup');
const file=join(directory,'MTCS PC.cmd');
if(process.platform!=='win32'||!process.env.APPDATA)throw new Error('This helper runs on Windows only.');
try{
 if(process.argv.includes('--disable')){await unlink(file).catch(error=>{if(error.code!=='ENOENT')throw error;});console.log('MTCS automatic startup disabled.');}
 else{const launcher=resolve(import.meta.dirname,'..','Start MTCS.cmd');if(/[\r\n%]/.test(launcher))throw new Error('Move MTCS to a folder whose name does not contain a percent sign.');await mkdir(directory,{recursive:true});await writeFile(file,'@echo off\r\ncall "'+launcher+'"\r\n');console.log('MTCS will start when you sign in to Windows. Keep the MTCS folder in its current location.');}
}catch(error){console.error(error.message);process.exitCode=1;}
