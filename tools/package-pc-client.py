"""Build the portable Windows PC client from source and a checksum-verified Node runtime."""
import argparse
import hashlib
import html
import json
import shutil
import struct
import zipfile
from pathlib import Path

root=Path(__file__).resolve().parents[1]
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--runtime',type=Path,required=True)
p.add_argument('--output',type=Path,required=True)
a=p.parse_args()
metadata=json.loads((a.runtime/'runtime-verification.json').read_text())
exe=a.runtime/'node.exe'
assert hashlib.sha256(exe.read_bytes()).hexdigest()==metadata['sha256']
with exe.open('rb') as f:
 assert f.read(2)==b'MZ'
 f.seek(0x3c);offset=struct.unpack('<I',f.read(4))[0];f.seek(offset)
 assert f.read(4)==b'PE\0\0' and struct.unpack('<H',f.read(2))[0]==0x8664
stage=root/'build'/'MTCS-PC-0.1.0-alpha'
if stage.exists():shutil.rmtree(stage)
stage.mkdir(parents=True)
shutil.copytree(root/'web',stage/'web')
shutil.copytree(root/'desktop',stage/'desktop',ignore=shutil.ignore_patterns('*.cmd'))
for launcher in (root/'desktop').glob('*.cmd'):
 text=launcher.read_text().replace('\r\n','\n').replace('\n','\r\n')
 (stage/launcher.name).write_bytes(text.encode('utf-8'))
(stage/'runtime').mkdir()
for src,dest in [('node.exe','node.exe'),('NODE-LICENSE.txt','NODE-LICENSE.txt')]:shutil.copy2(a.runtime/src,stage/'runtime'/dest)
shutil.copy2(root/'docs/MTCS-PC-START-HERE.md',stage/'README.md')
shutil.copy2(root/'docs/VERIFICATION_PC_0.1.0.md',stage/'VERIFICATION.md')
start='''<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MTCS PC — Start here</title><style>body{font:17px/1.6 Segoe UI,system-ui,sans-serif;max-width:820px;margin:40px auto;padding:24px;color:#e7edf4;background:#0b111a}h1,h2{color:#74d2bd}li{margin-bottom:14px}code{background:#192837;padding:3px 7px;border-radius:5px}a{color:#74d2bd}.note{background:#13202e;padding:16px 22px;border-radius:12px}pre{white-space:pre-wrap;font:inherit}</style><h1>MTCS PC Client</h1><p>0.1.0 alpha · Windows x64 · MTCS 0.1.14 workspace</p><ol><li>Extract the entire ZIP into a permanent folder.</li><li>Double-click <strong>Start MTCS.cmd</strong>. Create your PC login password, then create a vault or restore your Android encrypted backup.</li><li>Double-click <strong>Enable Phone Access.cmd</strong>. Tailscale must be connected on the PC and phone.</li><li>Open the printed <strong>PHONE ADDRESS</strong> in your phone browser. Sign in, then unlock the vault.</li></ol><div class="note">Keep the PC awake and the MTCS window running. PC login and vault passphrase are separate. This build shares the PC vault between browsers; the independent Android app continues to use its own vault.</div><h2>Detailed setup and first-build limits</h2><pre>'''+html.escape((stage/'README.md').read_text())+'''</pre></html>'''
(stage/'START-HERE.html').write_text(start)
files={str(path.relative_to(stage)).replace('\\','/'):hashlib.sha256(path.read_bytes()).hexdigest()for path in sorted(stage.rglob('*'))if path.is_file()}
(stage/'PACKAGE-VERIFICATION.json').write_text(json.dumps({'name':'MTCS PC Client','version':'0.1.0-alpha','workspaceVersion':'0.1.14-alpha','platform':'windows-x64','runtime':metadata,'files':files,'limitations':['Windows launch and actual Tailscale pairing require owner hardware.','Android attachments and automatic native-app synchronization are not included.']},indent=2))
a.output.parent.mkdir(parents=True,exist_ok=True)
with zipfile.ZipFile(a.output,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=6) as z:
 for path in sorted(stage.rglob('*')):
  if path.is_file():z.write(path,stage.name+'/'+path.relative_to(stage).as_posix())
with zipfile.ZipFile(a.output)as z:
 assert z.testzip() is None
 for name,sha in files.items():assert hashlib.sha256(z.read(stage.name+'/'+name)).hexdigest()==sha
 assert not any(name.lower().endswith(('.p12','.jks','.keystore','.apk')) or name.endswith('/account.json') or name.endswith('/vault.json') for name in z.namelist())
print(json.dumps({'file':str(a.output.resolve()),'bytes':a.output.stat().st_size,'sha256':hashlib.sha256(a.output.read_bytes()).hexdigest(),'runtime':metadata['version'],'entries':len(files)+1}))
