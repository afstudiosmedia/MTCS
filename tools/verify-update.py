"""Verify a signed MTCS update against a known prior APK; never accesses private signing keys."""
import argparse, hashlib, re, subprocess, sys
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--sdk',required=True);p.add_argument('--previous',required=True);p.add_argument('--candidate',required=True);p.add_argument('--build-tools',default='35.0.1');a=p.parse_args()
tools=Path(a.sdk)/'build-tools'/a.build_tools
suffix='.bat' if sys.platform=='win32' else ''
def inspect(file):
 signature=subprocess.run([str(tools/('apksigner'+suffix)),'verify','--print-certs',file],text=True,capture_output=True,check=True).stdout
 cert=re.search(r'Signer #1 certificate SHA-256 digest: ([a-f0-9]+)',signature)
 if not cert: raise SystemExit('Signing certificate could not be verified.')
 aapt='aapt2.exe' if sys.platform=='win32' else 'aapt2'
 metadata=subprocess.run([str(tools/aapt),'dump','badging',file],text=True,capture_output=True,check=True).stdout
 package=re.search(r"package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'",metadata)
 if not package:raise SystemExit('APK metadata could not be verified.')
 return cert[1],package[1],int(package[2]),package[3]
old,new=inspect(a.previous),inspect(a.candidate)
if old[0]!=new[0]:raise SystemExit('BLOCKED: signing certificate mismatch; do not uninstall or reset the existing app.')
if new[1]!='com.afstudiosmedia.mtcs' or old[1]!=new[1]:raise SystemExit('BLOCKED: package identity mismatch.')
if new[2]<=old[2]:raise SystemExit('BLOCKED: versionCode must increase.')
hash=hashlib.sha256()
with open(a.candidate,'rb')as f:
 while chunk:=f.read(1024*1024):hash.update(chunk)
print(f'Update compatible: {new[3]} (versionCode {new[2]})\nCertificate SHA-256: {new[0]}\nAPK SHA-256: {hash.hexdigest()}')
