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
stage=root/'build'/'MTCS-PC-0.1.2-alpha'
if stage.exists():shutil.rmtree(stage)
stage.mkdir(parents=True)
shutil.copytree(root/'web',stage/'web')
shutil.copytree(root/'desktop',stage/'desktop',ignore=shutil.ignore_patterns('*.cmd'))
for launcher in (root/'desktop').glob('*.cmd'):
 text=launcher.read_text().replace('\r\n','\n').replace('\n','\r\n')
 (stage/launcher.name).write_bytes(text.encode('utf-8'))
(stage/'runtime').mkdir()
for src,dest in [('node.exe','node.exe'),('NODE-LICENSE.txt','NODE-LICENSE.txt')]:shutil.copy2(a.runtime/src,stage/'runtime'/dest)
shutil.copy2(root/'docs/DESKTOP-BATCH-IMPORT.md',stage/'README.md')
shutil.copy2(root/'docs/MTCS-PC-START-HERE.md',stage/'PC-SETUP.md')
shutil.copy2(root/'docs/DESKTOP-BATCH-IMPORT.md',stage/'DESKTOP-BATCH-IMPORT.md')
shutil.copytree(root/'integrations/servemanager-desktop',stage/'ServeManager Scanner')
shutil.copy2(root/'docs/MTCS-SYNCHRONIZATION.md',stage/'SYNCHRONIZATION.md')
start='''<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MTCS PC 0.1.2</title><style>body{font:17px/1.6 Segoe UI,system-ui,sans-serif;max-width:850px;margin:40px auto;padding:24px;color:#e7edf4;background:#0b111a}h1,h2,a{color:#74d2bd}li{margin-bottom:14px}pre{white-space:pre-wrap;font:inherit}</style><h1>MTCS PC 0.1.2</h1><p>ServeManager desktop batch imports</p><ol><li>Extract the complete ZIP. Save your MTCS work and close its server window.</li><li>Run <strong>Update installed MTCS.cmd</strong> to update your existing installation. For a portable setup, run <strong>Start MTCS.cmd</strong> in this folder.</li><li>Follow the scanner setup below, scan the current company Jobs list, then import the encrypted file through <strong>Clients &amp; portals</strong>.</li></ol><h2>Setup and first scan</h2><pre>'''+html.escape((stage/'README.md').read_text())+'''</pre></html>'''
(stage/'START-HERE.html').write_text(start)
files={str(path.relative_to(stage)).replace('\\','/'):hashlib.sha256(path.read_bytes()).hexdigest()for path in sorted(stage.rglob('*'))if path.is_file()}
(stage/'PACKAGE-VERIFICATION.json').write_text(json.dumps({'name':'MTCS PC Client','version':'0.1.2-alpha','workspaceVersion':'0.1.17-alpha','platform':'windows-x64','runtime':metadata,'files':files,'limitations':['Windows launch and actual Tailscale pairing require owner hardware.','Scanned original attachments do not synchronize; locked or closed Android apps wait until next unlock.']},indent=2))
a.output.parent.mkdir(parents=True,exist_ok=True)
with zipfile.ZipFile(a.output,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=6) as z:
 for path in sorted(stage.rglob('*')):
  if path.is_file():z.write(path,stage.name+'/'+path.relative_to(stage).as_posix())
with zipfile.ZipFile(a.output)as z:
 assert z.testzip() is None
 for name,sha in files.items():assert hashlib.sha256(z.read(stage.name+'/'+name)).hexdigest()==sha
 assert not any(name.lower().endswith(('.p12','.jks','.keystore','.apk')) or name.endswith('/account.json') or name.endswith('/vault.json') for name in z.namelist())
print(json.dumps({'file':str(a.output.resolve()),'bytes':a.output.stat().st_size,'sha256':hashlib.sha256(a.output.read_bytes()).hexdigest(),'runtime':metadata['version'],'entries':len(files)+1}))
