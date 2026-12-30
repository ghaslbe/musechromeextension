"""Öffnet den Port für die Muse-Extension. Wird von Chrome gestartet (Native Messaging) und endet mit ihm.

stdin/stdout gehören dem Chrome-Protokoll: 4 Byte Länge, dann JSON.
"""
import hmac
import json
import os
import queue
import struct
import sys
import threading
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MAX_BODY = 200_000
OUT = sys.stdout.buffer
sys.stdout = sys.stderr
out_lock = threading.Lock()
pending = {}
token = ''


def to_chrome(msg):
    data = json.dumps(msg).encode()
    with out_lock:
        OUT.write(struct.pack('=I', len(data)) + data)
        OUT.flush()


def ask(msg, timeout):
    mid = uuid.uuid4().hex
    q = pending[mid] = queue.Queue(1)
    try:
        to_chrome({**msg, 'id': mid})
        return q.get(timeout=timeout)
    finally:
        pending.pop(mid, None)


class Handler(BaseHTTPRequestHandler):
    timeout = 30

    def reply(self, code, body):
        data = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def allowed(self):
        # Browser schicken bei fremden Seiten Origin mit: Webseiten dürfen hier nie etwas auslösen.
        if self.headers.get('Origin'):
            self.reply(403, {'error': 'Aufrufe aus Webseiten sind nicht erlaubt.'})
            return False
        given = self.headers.get('Authorization', '')
        if not token or not hmac.compare_digest(given.encode(), f'Bearer {token}'.encode()):
            self.reply(401, {'error': 'Schlüssel fehlt oder ist falsch.'})
            return False
        return True

    def do_GET(self):
        if not self.allowed():
            return
        if self.path != '/status':
            return self.reply(404, {'error': 'Es gibt GET /status, POST /task und POST /stop.'})
        self.forward({'type': 'status'}, 10)

    def do_POST(self):
        if not self.allowed():
            return
        try:
            size = int(self.headers.get('Content-Length') or 0)
            if not 0 <= size <= MAX_BODY:
                return self.reply(413, {'error': 'Auftrag ist zu groß.'})
            body = json.loads(self.rfile.read(size) or b'{}')
            assert isinstance(body, dict)
        except (ValueError, AssertionError):
            return self.reply(400, {'error': 'Der Inhalt muss ein JSON-Objekt sein.'})
        if self.path == '/stop':
            return self.forward({'type': 'stop'}, 10)
        if self.path != '/task':
            return self.reply(404, {'error': 'Es gibt GET /status, POST /task und POST /stop.'})
        prompt = body.get('prompt')
        if not isinstance(prompt, str) or not prompt.strip():
            return self.reply(400, {'error': 'prompt fehlt.'})
        self.forward({'type': 'task', 'prompt': prompt, 'new': body.get('new', True) is not False}, 900)

    def forward(self, msg, timeout):
        try:
            r = ask(msg, timeout)
        except queue.Empty:
            if msg['type'] == 'task':
                to_chrome({'type': 'stop', 'id': 'timeout'})
            return self.reply(504, {'error': 'Zeitüberschreitung'})
        r.pop('id', None)
        self.reply(409 if r.get('busy') else 502 if r.get('error') else 200, r)

    def log_message(self, *args):
        pass


def main():
    global token
    while True:
        head = sys.stdin.buffer.read(4)
        if len(head) < 4:
            os._exit(0)  # Chrome hat die Verbindung beendet
        msg = json.loads(sys.stdin.buffer.read(struct.unpack('=I', head)[0]))
        if msg.get('type') == 'config':
            token = msg['token']
            host = '0.0.0.0' if msg['lan'] else '127.0.0.1'
            try:
                server = ThreadingHTTPServer((host, msg['port']), Handler)
            except OSError as e:
                to_chrome({'type': 'error', 'message': f"Port {msg['port']} lässt sich nicht öffnen ({e.strerror})."})
                continue
            server.daemon_threads = True
            threading.Thread(target=server.serve_forever, daemon=True).start()
            to_chrome({'type': 'listening', 'address': f"{host}:{msg['port']}"})
        else:
            q = pending.get(msg.get('id'))
            if q:
                q.put(msg)


main()
