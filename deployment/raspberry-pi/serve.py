#!/usr/bin/env python3
"""Loopback-only static server; no utility connection and no access-log growth."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

class Handler(SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass
    def end_headers(self):
        if self.path.split("?", 1)[0].endswith("playlist.json"):
            self.send_header("Cache-Control", "no-store")
        super().end_headers()

if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", 8765), partial(Handler, directory="/opt/scada-showroom/www"))
    server.serve_forever()
