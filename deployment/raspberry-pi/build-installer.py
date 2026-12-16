#!/usr/bin/env python3
"""Pack exact git showroom plus verified previous ADS build and private local deck.
Usage: python3 deployment/raspberry-pi/build-installer.py OLD_SETUP.zip OUTPUT.sh
Pass --dist DIST to use a freshly built ADS application instead of the old byte-for-byte build.
"""
import argparse, hashlib, io, json, pathlib, shutil, subprocess, tarfile, tempfile, zipfile
P=pathlib.Path
def run(*a,**kw):return subprocess.check_output(a,**kw)
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def main():
    parser=argparse.ArgumentParser();parser.add_argument('previous',type=P);parser.add_argument('output',type=P);parser.add_argument('--dist',type=P);a=parser.parse_args()
    here=P(__file__).resolve().parent;repo=here.parent.parent
    head=run('git','-C',str(repo),'rev-parse','HEAD',text=True).strip()
    with tempfile.TemporaryDirectory() as t:
        tmp=P(t); pkg=tmp/'payload';pkg.mkdir()
        with zipfile.ZipFile(a.previous) as z:(tmp/'old.deb').write_bytes(z.read('SCADA-SETUP/SCADA-Setup.deb'))
        subprocess.run(['dpkg-deb','-x',str(tmp/'old.deb'),str(tmp/'old')],check=True)
        old=tmp/'old/usr/share/scada-demo/payload'
        previous_sha=(old/'SOURCE-COMMIT.txt').read_text().splitlines()[0]
        for name,h in json.loads((old/'SHA256SUMS.json').read_text()).items():
            if sha(old/name)!=h:raise RuntimeError('Previous package integrity mismatch '+name)
        if a.dist:
            shutil.copytree(a.dist,pkg/'www')
        else:
            # Compare exact git trees, not merge-base diff. Permit only deployment/showroom/tests/docs changes.
            changed=run('git','-C',str(repo),'diff','--name-only',previous_sha,head,text=True).splitlines()
            if any(not n.startswith(('public/showroom/','scripts/test-','.github/','deployment/raspberry-pi/','public/kiosk/')) for n in changed):
                raise RuntimeError('ADS source changed; provide fresh --dist')
            shutil.copytree(old/'www',pkg/'www')
        www=pkg/'www'
        for name in ('showroom','kiosk'):
            if (www/name).exists():shutil.rmtree(www/name)
        # git archive prevents packaging uncommitted HMI edits.
        archive=run('git','-C',str(repo),'archive',head,'public/showroom')
        with tarfile.open(fileobj=io.BytesIO(archive)) as tar:tar.extractall(tmp,filter='data')
        shutil.move(tmp/'public/showroom',www/'showroom')
        (www/'kiosk').mkdir();shutil.copy2(here/'kiosk.html',www/'kiosk/index.html')
        shutil.copytree(old/'slides',pkg/'slides')
        for n in ('setup.sh','deploy.py','serve.py','launch.sh','import-slides.py','scada-showroom.service'):
            shutil.copy2(here/n,pkg/n)
        (pkg/'SOURCE-COMMIT.txt').write_text(head+'\nADS: '+('fresh dist' if a.dist else previous_sha+' (unchanged source, verified prior build)')+'\n')
        (www/'health.json').write_text(json.dumps({'release':'V5.14','source':head,'ads_source':head if a.dist else previous_sha})+'\n')
        shutil.copy2(repo/'LICENSE',pkg/'LICENSE')
        manifest={str(p.relative_to(pkg)):sha(p) for p in pkg.rglob('*') if p.is_file()}
        (pkg/'SHA256SUMS.json').write_text(json.dumps(manifest,sort_keys=True))
        blob=tmp/'payload.tar.gz'
        with tarfile.open(blob,'w:gz') as tar:tar.add(pkg,arcname='payload')
        template=(here/'installer-header.sh').read_text().replace('@PAYLOAD_SHA256@',sha(blob))
        with a.output.open('wb') as f:f.write(template.encode());f.write(blob.read_bytes())
        a.output.chmod(0o755)
        print(a.output,sha(a.output),head)
if __name__=='__main__':main()
