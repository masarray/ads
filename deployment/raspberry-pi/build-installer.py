#!/usr/bin/env python3
"""Pack exact git showroom plus verified previous ADS build and private local deck.
Usage: python3 deployment/raspberry-pi/build-installer.py OLD_SETUP.zip OUTPUT.sh
Pass --dist DIST to use a freshly built ADS application instead of the old byte-for-byte build.
"""
import argparse, hashlib, io, json, pathlib, re, shutil, subprocess, tarfile, tempfile, zipfile
P=pathlib.Path
def run(*a,**kw):return subprocess.check_output(a,**kw)
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def main():
    parser=argparse.ArgumentParser();parser.add_argument('previous',type=P);parser.add_argument('output',type=P);parser.add_argument('--dist',type=P);a=parser.parse_args()
    here=P(__file__).resolve().parent;repo=here.parent.parent
    head=run('git','-C',str(repo),'rev-parse','HEAD',text=True).strip()
    def source(path):return run('git','-C',str(repo),'show',head+':'+path)
    release=re.search(rb'SCADA / EMS Showroom (V[0-9.]+)</title>',source('public/showroom/index.html')).group(1).decode()
    with tempfile.TemporaryDirectory() as t:
        tmp=P(t); pkg=tmp/'payload';pkg.mkdir()
        with zipfile.ZipFile(a.previous) as z:
            if 'SCADA-SETUP/SCADA-Setup.deb' in z.namelist():
                (tmp/'old.deb').write_bytes(z.read('SCADA-SETUP/SCADA-Setup.deb'))
                subprocess.run(['dpkg-deb','-x',str(tmp/'old.deb'),str(tmp/'old')],check=True)
                old=tmp/'old/usr/share/scada-demo/payload'
            else:
                names=[n for n in z.namelist() if re.fullmatch(r'(?:.*/)?SCADA-SMART-INSTALLER-V[0-9.]+\.sh',n)]
                if len(names)!=1:raise RuntimeError('Expected one prior Smart Installer shell')
                header,blob=z.read(names[0]).split(b'\n__SCADA_PAYLOAD_BELOW__\n',1)
                expected=re.search(rb'echo "([0-9a-f]{64})  \$tmp/payload.tar.gz"',header)
                if not expected or hashlib.sha256(blob).hexdigest().encode()!=expected.group(1):raise RuntimeError('Previous payload hash mismatch')
                with tarfile.open(fileobj=io.BytesIO(blob)) as tar:tar.extractall(tmp/'old',filter='data')
                old=tmp/'old/payload'
        previous_sha=(old/'SOURCE-COMMIT.txt').read_text().splitlines()[0]
        previous_ads=json.loads((old/'www/health.json').read_text()).get('ads_source') or previous_sha
        manifest=json.loads((old/'SHA256SUMS.json').read_text())
        actual={str(p.relative_to(old)) for p in old.rglob('*') if p.is_file() and p.name!='SHA256SUMS.json'}
        if actual!=set(manifest):raise RuntimeError('Previous payload file set mismatch')
        for name,h in manifest.items():
            if sha(old/name)!=h:raise RuntimeError('Previous package integrity mismatch '+name)
        if a.dist:
            shutil.copytree(a.dist,pkg/'www')
        else:
            # Compare exact git trees, not merge-base diff. Permit only deployment/showroom/tests/docs changes.
            changed=run('git','-C',str(repo),'diff','--name-only',previous_ads,head,text=True).splitlines()
            if any(n!='package-lock.json' and not n.startswith(('public/showroom/','scripts/test-','.github/','deployment/raspberry-pi/','public/kiosk/')) for n in changed):
                raise RuntimeError('ADS source changed; provide fresh --dist')
            shutil.copytree(old/'www',pkg/'www') # ADS production build uses pnpm-lock.yaml, not package-lock.json.
        www=pkg/'www'
        for name in ('showroom','kiosk'):
            if (www/name).exists():shutil.rmtree(www/name)
        # git archive prevents packaging uncommitted HMI edits.
        archive=run('git','-C',str(repo),'archive',head,'public/showroom')
        with tarfile.open(fileobj=io.BytesIO(archive)) as tar:tar.extractall(tmp,filter='data')
        shutil.move(tmp/'public/showroom',www/'showroom')
        (www/'kiosk').mkdir();(www/'kiosk/index.html').write_bytes(source('deployment/raspberry-pi/kiosk.html'))
        shutil.copytree(old/'slides',pkg/'slides')
        for n in ('setup.sh','deploy.py','serve.py','launch.sh','import-slides.py','scada-showroom.service'):
            (pkg/n).write_bytes(source('deployment/raspberry-pi/'+n))
        (pkg/'SOURCE-COMMIT.txt').write_text(head+'\nADS: '+('fresh dist' if a.dist else previous_ads+' (unchanged pnpm production source, verified prior build)')+'\n')
        (www/'health.json').write_text(json.dumps({'release':release,'source':head,'ads_source':head if a.dist else previous_ads})+'\n')
        (pkg/'LICENSE').write_bytes(source('LICENSE'))
        manifest={str(p.relative_to(pkg)):sha(p) for p in pkg.rglob('*') if p.is_file()}
        (pkg/'SHA256SUMS.json').write_text(json.dumps(manifest,sort_keys=True))
        blob=tmp/'payload.tar.gz'
        with tarfile.open(blob,'w:gz') as tar:tar.add(pkg,arcname='payload')
        template=source('deployment/raspberry-pi/installer-header.sh').decode().replace('@PAYLOAD_SHA256@',sha(blob))
        if release not in template or release not in (www/'kiosk/index.html').read_text():raise RuntimeError('Installer release label mismatch')
        with a.output.open('wb') as f:f.write(template.encode());f.write(blob.read_bytes())
        a.output.chmod(0o755)
        print(a.output,sha(a.output),head)
if __name__=='__main__':main()
