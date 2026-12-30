#!/usr/bin/env python3
import http.server, functools, os

class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()
    def blocked(self):
        # Never serve secrets or the player's learned data: dotfiles (.env, .git), save/, out/.
        from urllib.parse import unquote
        parts = [p for p in unquote(self.path.split('?')[0].split('#')[0]).replace('\\', '/').split('/') if p]
        return any(p.startswith('.') or p.lower() in ('save', 'out') for p in parts)
    def send_head(self):
        if self.blocked():
            self.send_error(404); return None
        return super().send_head()
    def do_GET(self):
        # Testing only: serve the game silenced.
        if self.path.split('?')[0] == '/src/audio.js':
            b = open(os.path.join(here, 'src/audio.js')).read().replace('.connect(master).connect(ac.destination)', '.connect(master)').encode()
            self.send_response(200); self.send_header('Content-Type', 'text/javascript'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b); return
        super().do_GET()
    def do_POST(self):
        # Testing only: save captured frames posted from the page.
        import base64, re
        n = int(self.headers.get('Content-Length', 0)); body = self.rfile.read(n).decode()
        name = re.sub(r'[^a-z0-9_.-]', '', self.path.split('/')[-1].lower())
        data = body.split(',', 1)[1]
        open(os.path.join(out, name), 'wb').write(base64.b64decode(data))
        self.send_response(200); self.end_headers()
    def log_message(self, *a): pass

here = __import__('sys').argv[1]
out = __import__('sys').argv[3]
# The browser asks for dozens of files at once; the default queue of 5 drops some, and the 3D view fails to start.
class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 128
assert open(os.path.join(here, 'src/audio.js')).read().count('.connect(master).connect(ac.destination)') == 1, 'mute patch did not apply: refusing to serve unmuted'
Server(('127.0.0.1', int(__import__('sys').argv[2])), functools.partial(Handler, directory=here)).serve_forever()
