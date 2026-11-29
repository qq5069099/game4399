"""Local-only dev server for 005 cover export.
Serves 005/ and accepts POST /save?name=... to write covers/*.png.
Not part of the game package.
"""
import http.server
import os
import socketserver
import urllib.parse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
COVERS = os.path.join(ROOT, "covers")
ALLOWED = {"cover-512x384.png", "cover-320x240.png", "icon-200x200.png"}
os.makedirs(COVERS, exist_ok=True)


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path != "/save":
            self.send_error(404)
            return
        query = urllib.parse.parse_qs(parsed.query)
        name = query.get("name", [""])[0]
        if name not in ALLOWED:
            self.send_error(400, "bad name")
            return
        length = int(self.headers.get("Content-Length", "0"))
        data = self.rfile.read(length)
        with open(os.path.join(COVERS, name), "wb") as fh:
            fh.write(data)
        self.send_response(200)
        self.send_header("Content-Type", "text/plain")
        self.end_headers()
        self.wfile.write(b"ok")

    def log_message(self, fmt, *args):
        pass


with socketserver.TCPServer(("127.0.0.1", 8134), Handler) as httpd:
    print("READY 8134", flush=True)
    httpd.serve_forever()
