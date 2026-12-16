#!/usr/bin/env python3
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_): pass
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()
class Server(ThreadingHTTPServer):
    daemon_threads = True
    def get_request(self):
        conn, addr = super().get_request()
        conn.settimeout(15)
        return conn, addr
if __name__ == "__main__":
    Server(("127.0.0.1", int(os.getenv("SCADA_PORT", "8765"))),
           partial(Handler, directory=os.getenv("SCADA_WWW", "/opt/scada-showroom/www"))).serve_forever()
