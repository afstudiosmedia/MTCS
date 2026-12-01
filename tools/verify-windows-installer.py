"""Check actual NSIS payload bytes and the explicit, data-preserving uninstall policy."""
import argparse
import hashlib
import json
import re
import struct
import subprocess
import tempfile
from pathlib import Path

root=Path(__file__).resolve().parents[1]
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--installer',type=Path,required=True)
p.add_argument('--sevenzip',type=Path,required=True)
p.add_argument('--receipt',type=Path,default=root/'build/windows-installer/installer-verification.json')
a=p.parse_args()
receipt=json.loads(a.receipt.read_text());blob=a.installer.read_bytes()
assert hashlib.sha256(blob).hexdigest()==receipt['sha256']
assert blob[:2]==b'MZ'
pe=struct.unpack_from('<I',blob,0x3c)[0];assert blob[pe:pe+4]==b'PE\0\0'
assert struct.unpack_from('<H',blob,pe+4)[0]==0x14c,'Expected the standard NSIS x86 bootstrap for the x64 payload'
assert b'level="asInvoker"'in blob,'Installer must run as the current user'
assert 'MTCS PC Setup'.encode('utf-16-le')in blob
optional=pe+24;assert struct.unpack_from('<H',blob,optional)[0]==0x10b
certificate=struct.unpack_from('<II',blob,optional+96+4*8);assert certificate==(0,0),'Update signing metadata if adding Authenticode signing'
subprocess.run([str(a.sevenzip.resolve()),'t',str(a.installer.resolve())],check=True,stdout=subprocess.DEVNULL)
with tempfile.TemporaryDirectory(prefix='mtcs-installer-verify-')as directory:
    subprocess.run([str(a.sevenzip.resolve()),'x','-y',str(a.installer.resolve()),'-o'+directory],check=True,stdout=subprocess.DEVNULL)
    for name,sha in receipt['files'].items():
        path=Path(directory)/name;assert path.is_file(),name
        assert hashlib.sha256(path.read_bytes()).hexdigest()==sha,name
source=(root/'desktop/installer/mtcs.nsi').read_text()
remove=(root/'build/windows-installer/remove-files.nsh').read_text()
assert 'RequestExecutionLevel user'in source and 'SetShellVarContext current'in source
assert '$LOCALAPPDATA\\Programs\\MTCS'in source
assert not re.search(r'RMDir\s+/r',source+'\n'+remove,re.I)
assert 'HKLM'not in source
assert all(not any(value in line for value in ['*','?','$PROFILE','$APPDATA','$LOCALAPPDATA'])for line in remove.splitlines())
removed=[]
for line in remove.splitlines():
    match=re.fullmatch(r'Delete /REBOOTOK "\$INSTDIR\\([^\"]+)"',line)
    if match:removed.append(match[1].replace('\\','/'))
assert set(removed)==set(receipt['files'])and len(removed)==len(receipt['files'])
for line in source.splitlines():
    if re.match(r'\s*Delete\s',line):
        assert any(prefix in line for prefix in ['$DESKTOP\\MTCS PC.lnk','$SMSTARTUP\\MTCS PC.cmd','$SMPROGRAMS\\MTCS\\','$INSTDIR\\Uninstall MTCS PC.exe']),line
assert not any(Path(name).name.lower()in ['vault.json','account.json','sync-devices.json','pc-config.json']for name in removed)
print(json.dumps({'result':'pass','payloadFilesVerified':len(receipt['files']),'perUserManifest':True,'uninstallDeletesKnownFilesOnly':True,'caseDataExcluded':True,'sha256':receipt['sha256'],'bytes':len(blob),'windowsInstallRuntimeTested':False,'codeSigned':False}))
