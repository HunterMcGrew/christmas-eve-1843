"""Rebuilds the game's tex/ folder. Run it, then open one of these and wait for "done" in the title:
http://127.0.0.1:8802/town-assets/tools/pack.html  scans to small webp pictures
http://127.0.0.1:8802/town-assets/tools/bake.html  soft shade and moon shadows; run again whenever buildings or U.moonDir change
"""
import http.server, os, re
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript', '.webp': 'image/webp'}
    def __init__(s, *a): super().__init__(*a, directory=ROOT)
    def end_headers(s): s.send_header('Cache-Control', 'no-store'); super().end_headers()
    def do_PUT(s):
        n = s.path.lstrip('/')
        if not re.fullmatch(r'[\w-]+\.webp', n): return s.send_error(400)
        open(f'{ROOT}/christmas-eve-1843/tex/{n}', 'wb').write(s.rfile.read(int(s.headers['Content-Length']))); s.send_response(204); s.end_headers()
print(__doc__); http.server.ThreadingHTTPServer(('127.0.0.1', 8802), H).serve_forever()
