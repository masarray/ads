#!/usr/bin/env python3
"""Non-destructive verification of extracted installer package on Linux."""
import importlib.util, pathlib, tempfile, threading, hashlib, json, sys
P=pathlib.Path
pkg=P(sys.argv[1]).resolve()
sys.dont_write_bytecode=True
def load(n):
    spec=importlib.util.spec_from_file_location(n,pkg/(n+'.py'));m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
d=load('deploy');s=load('serve')
d.verify()
print('PASS all payload SHA256 hashes')
with tempfile.TemporaryDirectory(dir=pkg.parent) as t:
    a=P(t)/'a';b=P(t)/'b';a.mkdir();b.mkdir();(a/'old').touch();(b/'new').touch()
    d.exchange(a,b);assert (a/'new').exists() and (b/'old').exists()
    d.exchange(a,b);assert (a/'old').exists() and (b/'new').exists()
print('PASS atomic directory swap and reverse swap')
from functools import partial
link=pkg/'www/kiosk/slides';link.symlink_to(pkg/'slides')
server=s.Server(('127.0.0.1',0),partial(s.Handler,directory=str(pkg/'www')))
d.BASE='http://127.0.0.1:'+str(server.server_port)+'/'
thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
try:
    d.health(pkg/'www',pkg/'slides')
    print('PASS every HTTP byte, entry route, and slide ('+str(len(d.playlist_check(pkg/'slides')))+')')
    marker=pkg/'www/health.json';original=marker.read_bytes()
    assert json.loads(original)['source']
finally:
    server.shutdown();server.server_close();link.unlink()
