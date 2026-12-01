// Read only vault.json from an Android complete backup without loading its document archive.
const LIMIT=25*1024*1024,decoder=new TextDecoder();
export async function readPcBackup(file){
 if(!file.name.toLowerCase().endsWith('.zip')){if(file.size>LIMIT)throw new Error('Backup is larger than 25 MiB.');return file.text();}
 const end=await file.slice(Math.max(0,file.size-65557)).arrayBuffer(),view=new DataView(end);let eocd=-1;
 for(let i=end.byteLength-22;i>=0;i--)if(view.getUint32(i,true)===0x06054b50&&i+22+view.getUint16(i+20,true)===end.byteLength){eocd=i;break;}
 if(eocd<0||view.getUint16(eocd+4,true)||view.getUint16(eocd+6,true))throw new Error('Choose a standard MTCS backup ZIP.');
 const directorySize=view.getUint32(eocd+12,true),directoryOffset=view.getUint32(eocd+16,true);
 if(directorySize>8*1024*1024||directoryOffset+directorySize>file.size)throw new Error('Backup ZIP directory is invalid or too large.');
 const central=new DataView(await file.slice(directoryOffset,directoryOffset+directorySize).arrayBuffer());let offset=0,match;
 while(offset+46<=central.byteLength){
  if(central.getUint32(offset,true)!==0x02014b50)throw new Error('Backup ZIP directory is invalid.');
  const nameLength=central.getUint16(offset+28,true),extra=central.getUint16(offset+30,true),comment=central.getUint16(offset+32,true);
  if(offset+46+nameLength+extra+comment>central.byteLength)throw new Error('Backup ZIP is truncated.');
  const name=decoder.decode(new Uint8Array(central.buffer,offset+46,nameLength));
  if(name==='vault.json'){
   if(match)throw new Error('Backup has duplicate vault entries.');
   match={flags:central.getUint16(offset+8,true),method:central.getUint16(offset+10,true),compressed:central.getUint32(offset+20,true),size:central.getUint32(offset+24,true),start:central.getUint32(offset+42,true)};
  }
  offset+=46+nameLength+extra+comment;
 }
 if(!match||match.flags&1||![0,8].includes(match.method)||match.size>LIMIT||match.compressed>LIMIT+65536)throw new Error('Backup does not contain a supported MTCS vault.');
 const header=new DataView(await file.slice(match.start,match.start+30).arrayBuffer());
 if(header.byteLength!==30||header.getUint32(0,true)!==0x04034b50)throw new Error('Backup vault entry is invalid.');
 const start=match.start+30+header.getUint16(26,true)+header.getUint16(28,true);
 if(start+match.compressed>directoryOffset)throw new Error('Backup vault entry is truncated.');
 let stream=file.slice(start,start+match.compressed).stream();if(match.method===8)stream=stream.pipeThrough(new DecompressionStream('deflate-raw'));
 const chunks=[];let size=0;const reader=stream.getReader();
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>LIMIT){await reader.cancel();throw new Error('Backup vault exceeds 25 MiB.');}chunks.push(value);}}finally{reader.releaseLock();}
 if(size!==match.size)throw new Error('Backup vault size does not match.');
 return new Blob(chunks).text();
}
