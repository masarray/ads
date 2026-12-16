#!/usr/bin/env python3
"""Install or repair on a dedicated Pi OS Desktop, preserving the last working web root."""
import ctypes, fcntl, hashlib, json, os, pathlib, pwd, re, shutil, subprocess, sys, tempfile, time, urllib.request
P=pathlib.Path; PKG=P(__file__).resolve().parent
ROOT=P('/opt/scada-showroom'); DATA=P('/var/lib/scada-showroom/slides')
BASE='http://127.0.0.1:8765/'
def run(*args, **kw):
    return subprocess.run(args,check=True,**kw)
def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()
def exchange(a,b):
    fn=ctypes.CDLL(None,use_errno=True).renameat2
    fn.argtypes=[ctypes.c_int,ctypes.c_char_p,ctypes.c_int,ctypes.c_char_p,ctypes.c_uint]
    if fn(-100,os.fsencode(a),-100,os.fsencode(b),2):
        e=ctypes.get_errno(); raise OSError(e,os.strerror(e))
def atomic(dest, content, mode=0o644):
    dest.parent.mkdir(parents=True,exist_ok=True)
    fd,name=tempfile.mkstemp(dir=dest.parent)
    try:
        with os.fdopen(fd,'wb') as f: f.write(content); f.flush(); os.fsync(f.fileno())
        os.chmod(name,mode); os.replace(name,dest)
    finally:
        if os.path.exists(name): os.unlink(name)
def user_pick():
    def valid(u): return u.pw_uid>=1000 and u.pw_uid<60000 and u.pw_name!='rpi-first-boot-wizard' and P(u.pw_dir).is_dir() and not u.pw_shell.endswith(('false','nologin'))
    name=os.environ.get('SUDO_USER','')
    if name and name!='root':
        u=pwd.getpwnam(name)
        if valid(u): return u
    users=[u for u in pwd.getpwall() if valid(u)]
    if len(users)==1:return users[0]
    raise RuntimeError('Run Setup from the regular Pi desktop account (not root login)')
def verify():
    manifest=json.loads((PKG/'SHA256SUMS.json').read_text())
    actual={str(p.relative_to(PKG)) for p in PKG.rglob('*') if p.is_file() and p.name!='SHA256SUMS.json'}
    if actual!=set(manifest): raise RuntimeError('Incomplete/extra package files')
    for n,h in manifest.items():
        p=PKG/n
        if p.is_symlink() or sha(p)!=h: raise RuntimeError('Package checksum mismatch: '+n)
def deps():
    missing=[p for p in ('curl','flock','raspi-config','systemctl','runuser','setsid','lightdm') if not shutil.which(p)]
    browser=shutil.which('chromium') or shutil.which('chromium-browser')
    if not missing and browser:return
    opts=['apt-get','-o','DPkg::Lock::Timeout=120','-o','Acquire::Retries=1','-o','Acquire::http::Timeout=25','-o','Acquire::https::Timeout=25']
    packages=['curl','util-linux','raspi-config','lightdm','systemd']
    if not browser:
        def avail(p):return subprocess.run(['apt-cache','show',p],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL).returncode==0
        if not any(avail(p) for p in ('chromium','chromium-browser')):run(*opts,'update')
        packages.append('chromium' if avail('chromium') else 'chromium-browser')
    cmd=opts+['--no-remove','-y','install']+packages
    try:run(*cmd,env={**os.environ,'DEBIAN_FRONTEND':'noninteractive'})
    except subprocess.CalledProcessError:
        run(*opts,'update');run(*cmd,env={**os.environ,'DEBIAN_FRONTEND':'noninteractive'})
    if not (shutil.which('chromium') or shutil.which('chromium-browser')):raise RuntimeError('Chromium unavailable')
def http(route):
    with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(BASE+route,timeout=4) as r:return r.read()
def playlist_check(directory):
    v=json.loads((directory/'playlist.json').read_text()); names=v['slides']
    if not isinstance(names,list) or not 1<=len(names)<=200:raise RuntimeError('Invalid slide playlist count')
    for n in names:
        if not isinstance(n,str) or not re.fullmatch(r'[A-Za-z0-9_-]+/[A-Za-z0-9_.-]+\.(?:png|jpg|jpeg|webp|svg)',n,re.I) or not (directory/n).is_file():raise RuntimeError('Missing/invalid slide: '+str(n))
    return names
def health(www,slides):
    wanted=(www/'health.json').read_bytes()
    for _ in range(30):
        try:
            if http('health.json')==wanted:break
        except OSError: pass
        time.sleep(1)
    else:raise RuntimeError('Local service did not serve new release')
    for p in www.rglob('*'):
        if p.is_file() and not p.is_symlink():
            rel=p.relative_to(www).as_posix()
            if hashlib.sha256(http(rel)).hexdigest()!=sha(p):raise RuntimeError('HTTP mismatch: '+rel)
    for route in ['kiosk/','showroom/','app/']:
        if http(route)!=(www/route/'index.html').read_bytes():raise RuntimeError('Entry route mismatch: '+route)
    if http('kiosk/slides/playlist.json')!=(slides/'playlist.json').read_bytes():raise RuntimeError('Playlist mismatch')
    for n in playlist_check(slides):
        if http('kiosk/slides/'+n)!=(slides/n).read_bytes():raise RuntimeError('Slide mismatch: '+n)
def main():
    if os.geteuid()!=0:raise RuntimeError('Run setup using sudo')
    if not P('/proc/device-tree/model').exists() or b'Raspberry Pi 5' not in P('/proc/device-tree/model').read_bytes():raise RuntimeError('This setup targets Raspberry Pi 5')
    u=user_pick(); print('Desktop account:',u.pw_name,flush=True)
    verify(); deps()
    ROOT.mkdir(mode=0o755,parents=True,exist_ok=True)
    if shutil.disk_usage(ROOT).free < 150*1024**2:raise RuntimeError('Need at least 150 MB available')
    www=ROOT/'www'; stage=P(tempfile.mkdtemp(prefix='.www-stage-',dir=ROOT))
    backup=ROOT/'www.previous'; files={}; switched=False; preserve_stage=False; fresh=not www.exists()
    active=subprocess.run(['systemctl','is-active','--quiet','scada-showroom.service']).returncode==0
    try:
        print('Staging complete offline runtime...',flush=True)
        shutil.copytree(PKG/'www',stage,dirs_exist_ok=True); stage.chmod(0o755)
        DATA.mkdir(parents=True,exist_ok=True)
        # Fill only missing deck files; never replace the user's existing playlist.
        for p in (PKG/'slides').rglob('*'):
            if p.is_file():
                dst=DATA/p.relative_to(PKG/'slides')
                if not dst.exists():
                    dst.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(p,dst);os.chown(dst,u.pw_uid,u.pw_gid)
        playlist_check(DATA)
        os.chown(DATA,u.pw_uid,u.pw_gid);DATA.chmod(0o755)
        (stage/'kiosk/slides').symlink_to(DATA,target_is_directory=True)
        for src,dest,mode in [
            ('serve.py',ROOT/'serve.py',0o644),('launch.sh',ROOT/'launch.sh',0o755),
            ('import-slides.py',ROOT/'import-slides.py',0o755),
            ('SOURCE-COMMIT.txt',ROOT/'SOURCE-COMMIT.txt',0o644),
            ('scada-showroom.service',P('/etc/systemd/system/scada-showroom.service'),0o644)]:
            files[dest]=(dest.read_bytes(),dest.stat().st_mode&0o777) if dest.exists() else None
            atomic(dest,(PKG/src).read_bytes(),mode)
        if fresh:stage.rename(www)
        else:exchange(www,stage)
        switched=True
        run('systemctl','daemon-reload');run('systemctl','restart','scada-showroom.service')
        health(www,DATA)
        print('PASS: exact local runtime and all slides via HTTP',flush=True)
        # Official Pi OS desktop autologin; verify effective LightDM config.
        env={**os.environ,'SUDO_USER':u.pw_name}
        run('raspi-config','nonint','do_boot_behaviour','B4',env=env)
        config=run('lightdm','--show-config',capture_output=True,text=True)
        if not re.search(r'\bautologin-user='+re.escape(u.pw_name)+r'(?:\s|$)',config.stdout+'\n'+config.stderr,re.M):
            raise RuntimeError('LightDM autologin not confirmed for '+u.pw_name)
        run('raspi-config','nonint','do_blanking','1',env=env)
        # Write as desktop user, preserve existing labwc startup.
        run('runuser','-u',u.pw_name,'--','python3','-c',AUTOSTART,u.pw_dir)
        run('systemctl','set-default','graphical.target')
        run('systemctl','enable','scada-showroom.service')
        if not fresh:
            if backup.is_symlink():raise RuntimeError('Unexpected previous backup symlink')
            if backup.exists():shutil.rmtree(backup)
            stage.rename(backup)
        switched=False
        os.sync()
        print('INSTALL PASS — cold boot acceptance still required. Source: '+(PKG/'SOURCE-COMMIT.txt').read_text().strip(),flush=True)
    except BaseException:
        print('INSTALL FAILED — attempting runtime rollback',file=sys.stderr,flush=True)
        if switched:
            if fresh:www.rename(stage)
            else:
                try:exchange(www,stage)
                except BaseException:
                    preserve_stage=True
                    print('ROLLBACK ERROR: previous runtime retained at '+str(stage),file=sys.stderr)
                    raise
        for dest,old in files.items():
            if old:atomic(dest,*old)
            else:dest.unlink(missing_ok=True)
        subprocess.run(['systemctl','daemon-reload'])
        subprocess.run(['systemctl','restart' if active else 'stop','scada-showroom.service'])
        raise
    finally:
        if stage.exists() and not preserve_stage:shutil.rmtree(stage)
AUTOSTART=r"""
import pathlib,sys,os
home=pathlib.Path(sys.argv[1]); config=home/'.config'
for d in ('labwc','autostart','scada-showroom'):(config/d).mkdir(parents=True,exist_ok=True)
a=config/'labwc/autostart'
default=pathlib.Path('/etc/xdg/labwc/autostart')
s=a.read_text() if a.exists() else default.read_text() if default.exists() else ''
line='/opt/scada-showroom/launch.sh &'
if line not in s:s=s.rstrip()+'\n# SCADA Showroom\n'+line+'\n'
a.write_text(s);a.chmod(a.stat().st_mode|0o100)
(config/'autostart/scada-showroom.desktop').write_text('[Desktop Entry]\nType=Application\nName=SCADA Showroom\nExec=/opt/scada-showroom/launch.sh\nTerminal=false\n')
(config/'scada-showroom/disabled').unlink(missing_ok=True)
apps=home/'.local/share/applications';apps.mkdir(parents=True,exist_ok=True)
(apps/'scada-demo-setup.desktop').write_text('[Desktop Entry]\nType=Application\nHidden=true\n')
"""
if __name__=='__main__':
    with open('/run/lock/scada-deploy.lock','a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        main()
    if '--no-reboot' not in sys.argv:
        print('Rebooting into SCADA kiosk...',flush=True);run('systemctl','reboot')
