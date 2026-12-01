import {deflateRawSync,crc32} from 'node:zlib';
// Standard ZIP with a data descriptor, matching Android ZipOutputStream's layout.
export function androidBackupZip(encrypted){
 const entries=[['vault.json',Buffer.from(encrypted)],['documents/fictional/encrypted.bin',Buffer.from('fictional encrypted attachment placeholder')]],parts=[],directory=[];let offset=0;
 for(const [filename,data]of entries){
  const name=Buffer.from(filename),compressed=deflateRawSync(data,{level:0}),crc=crc32(data),local=Buffer.alloc(30),descriptor=Buffer.alloc(16),central=Buffer.alloc(46);
  local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(8,6);local.writeUInt16LE(8,8);local.writeUInt16LE(name.length,26);
  descriptor.writeUInt32LE(0x08074b50);descriptor.writeUInt32LE(crc,4);descriptor.writeUInt32LE(compressed.length,8);descriptor.writeUInt32LE(data.length,12);
  central.writeUInt32LE(0x02014b50);central.writeUInt16LE(20,6);central.writeUInt16LE(8,8);central.writeUInt16LE(8,10);central.writeUInt32LE(crc,16);central.writeUInt32LE(compressed.length,20);central.writeUInt32LE(data.length,24);central.writeUInt16LE(name.length,28);central.writeUInt32LE(offset,42);
  parts.push(local,name,compressed,descriptor);directory.push(central,name);offset+=local.length+name.length+compressed.length+descriptor.length;
 }
 const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(directory.reduce((size,b)=>size+b.length,0),12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...parts,...directory,end]);
}
