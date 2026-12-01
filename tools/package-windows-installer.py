"""Create a per-user Windows setup EXE from an already verified MTCS portable ZIP."""
import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import zipfile
from pathlib import Path, PurePosixPath
from PIL import Image

root=Path(__file__).resolve().parents[1]
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--payload',type=Path,required=True)
p.add_argument('--expected-sha256',required=True)
p.add_argument('--output',type=Path,required=True)
p.add_argument('--makensis',type=Path,required=True)
p.add_argument('--nsis-dir',type=Path,required=True)
a=p.parse_args()
assert hashlib.sha256(a.payload.read_bytes()).hexdigest()==a.expected_sha256,'Portable package checksum mismatch'
work=root/'build'/'windows-installer'
if work.exists():shutil.rmtree(work)
work.mkdir(parents=True)
stage=work/'payload';stage.mkdir()
with zipfile.ZipFile(a.payload)as archive:
    assert archive.testzip()is None
    entries=[i for i in archive.infolist()if not i.is_dir()]
    assert sum(i.file_size for i in entries)<300*1024*1024
    prefixes={i.filename.split('/')[0]for i in entries};assert len(prefixes)==1
    prefix=prefixes.pop()+'/'
    for entry in entries:
        name=entry.filename[len(prefix):]
        assert re.fullmatch(r'[A-Za-z0-9_./ -]+',name),name
        assert not PurePosixPath(name).is_absolute()and'..'not in PurePosixPath(name).parts
        target=stage/name;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(archive.read(entry))
manifest=json.loads((stage/'PACKAGE-VERIFICATION.json').read_text())
assert manifest['platform']=='windows-x64'
for name,checksum in manifest['files'].items():
    assert (stage/name).is_file()and hashlib.sha256((stage/name).read_bytes()).hexdigest()==checksum,name
assert {p.relative_to(stage).as_posix()for p in stage.rglob('*')if p.is_file()}==set(manifest['files'])|{'PACKAGE-VERIFICATION.json'}
version=manifest['version'];match=re.fullmatch(r'(\d+)\.(\d+)\.(\d+)(?:-[A-Za-z0-9.]+)?',version);assert match
Image.open(stage/'web'/'icon-512.png').convert('RGBA').save(stage/'MTCS.ico',format='ICO',sizes=[(16,16),(32,32),(48,48),(64,64),(128,128),(256,256)])
(stage/'INSTALLER-README.txt').write_text('MTCS PC '+version+'\n\nInstalled for the current Windows account.\nApplication: %LOCALAPPDATA%\\Programs\\MTCS\nRecords: %LOCALAPPDATA%\\MTCS-PC\n\nClose the MTCS PC window before installing an update or uninstalling.\nExisting vault, login and pairing settings are retained.\nUninstall removes known application files and shortcuts only; records are kept.\nStart menu > MTCS includes the application, phone-access helpers and setup guide.\nThe existing browser interface and server window are retained.\n',encoding='utf-8')
(stage/'INSTALLER-START-HERE.html').write_text('''<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MTCS PC setup</title><style>body{font:17px/1.6 Segoe UI,system-ui,sans-serif;max-width:800px;margin:40px auto;padding:24px;color:#e7edf4;background:#0b111a}h1,h2,a{color:#74d2bd}li{margin:12px 0}.note{background:#13202e;padding:16px 22px;border-radius:12px}</style><h1>MTCS PC is installed</h1><ol><li>Open <strong>Start menu → MTCS → MTCS PC</strong>, or use the desktop shortcut.</li><li>The client opens in your default browser. Reuse your existing PC login and vault passphrase. For a new setup, create the PC login first.</li><li>Keep the MTCS server window running while using the client or synchronizing your phone.</li></ol><h2>Connect Android MTCS</h2><ol><li>Open <strong>Start menu → MTCS → Enable phone access</strong>. Connect Tailscale on the PC and phone.</li><li>In Android MTCS 0.1.15 or later, open <strong>More → Synchronization → Connect / synchronization settings</strong>.</li><li>Enter the private HTTPS phone address shown by the PC and your PC login password. Choose <strong>Connect and synchronize</strong>.</li></ol><p><a href="SYNCHRONIZATION.md">Detailed synchronization guide</a></p><div class="note">Both apps keep encrypted local records. New offline edits synchronize after reconnecting while the Android vault is unlocked. Scanned original attachments remain in Android storage.</div><h2>Startup and uninstall</h2><p>Use the MTCS Start menu startup helpers to enable or disable starting with Windows. Close the MTCS PC window before updating or uninstalling.</p><p>Uninstall through Windows Installed apps or <strong>Start menu → MTCS → Uninstall MTCS PC</strong>. Your encrypted case records, login and pairing data are retained in the separate MTCS-PC data folder.</p></html>''',encoding='utf-8')
files=sorted(p.relative_to(stage).as_posix()for p in stage.rglob('*')if p.is_file())
assert not any(PurePosixPath(name).name.lower()in ['vault.json','account.json','sync-devices.json','pc-config.json']for name in files)
install=[];current=None
for name in files:
    parent=PurePosixPath(name).parent.as_posix()
    if parent!=current:
        folder=''if parent=='.'else '\\'+parent.replace('/','\\')
        install.append('SetOutPath "$INSTDIR'+folder+'"');current=parent
    install.append('File "/oname='+PurePosixPath(name).name+'" "'+str((stage/name).resolve())+'"')
(work/'install-files.nsh').write_text('\n'.join(install)+'\n')
remove=['Delete /REBOOTOK "$INSTDIR\\'+name.replace('/','\\')+'"'for name in files]
folders={p.parent for name in files for p in [PurePosixPath(name)]if p.parent!=PurePosixPath('.')}
for folder in sorted(folders,key=lambda p:len(p.parts),reverse=True):remove.append('RMDir "$INSTDIR\\'+str(folder).replace('/','\\')+'"')
(work/'remove-files.nsh').write_text('\n'.join(remove)+'\n')
# Guard the uninstall list and source before cross-compiling the Windows executable.
assert not any('RMDir /'in line or '$LOCALAPPDATA' in line or '$PROFILE' in line for line in remove)
assert len([line for line in remove if line.startswith('Delete ')])==len(files)
a.output.parent.mkdir(parents=True,exist_ok=True)
size_kb=(sum((stage/name).stat().st_size for name in files)+1023)//1024
command=[str(a.makensis.resolve()),'-V3','-WX',
         '-DMTCS_VERSION='+version,'-DMTCS_WIN_VERSION='+'.'.join(match.groups())+'.0',
         '-DMTCS_OUTPUT='+str(a.output.resolve()),'-DMTCS_ICON='+str((stage/'MTCS.ico').resolve()),
         '-DMTCS_INSTALL_INCLUDE='+str((work/'install-files.nsh').resolve()),
         '-DMTCS_REMOVE_INCLUDE='+str((work/'remove-files.nsh').resolve()),
         '-DMTCS_SIZE_KB='+str(size_kb),str(root/'desktop'/'installer'/'mtcs.nsi')]
env={**os.environ,'NSISDIR':str(a.nsis_dir.resolve())}
subprocess.run(command,env=env,check=True)
assert a.output.read_bytes()[:2]==b'MZ'
receipt={'installer':str(a.output.resolve()),'version':version,'sha256':hashlib.sha256(a.output.read_bytes()).hexdigest(),'bytes':a.output.stat().st_size,'portablePayloadSha256':a.expected_sha256,'files':{name:hashlib.sha256((stage/name).read_bytes()).hexdigest()for name in files},'installLocation':'%LOCALAPPDATA%\\Programs\\MTCS','dataLocation':'%LOCALAPPDATA%\\MTCS-PC','perUser':True,'uninstallKeepsRecords':True,'windowsRuntimeTested':False,'codeSigned':False}
(work/'installer-verification.json').write_text(json.dumps(receipt,indent=2))
print(json.dumps({k:v for k,v in receipt.items()if k!='files'}))
