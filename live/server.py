#!/usr/bin/env python3
"""server.py - tiny local web server used during a live (127.0.0.1 only).
  /                -> game files (game/)          /run.json  -> today's plan (game, city, duration, break times)
  /tts?text=...    -> Piper TTS (wav)             /cmds      -> chat commands since last call (then cleared)
  /chat            -> last chat messages          /stats     -> real channel stats (if available)
  POST /event      -> game logs events (crash, six, trending...) used later by the Shorts cutter
Preview on your own PC:  python live/server.py   then open  http://localhost:8000/index.html?game=bike&city=dubai&minutes=10
"""
import hashlib
import json
import pathlib
import sys
import tempfile
import threading
import time
import urllib.parse
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = pathlib.Path(__file__).resolve().parents[1]
GAME = ROOT / "game"
sys.path.insert(0, str(ROOT / "tools"))
import tts  # noqa: E402

STATE = {"plan": None, "cmds": [], "chat": [], "events": [], "stats": {}, "ended": False, "last_cmd": {}}
LOCK = threading.Lock()
CACHE = pathlib.Path(tempfile.gettempdir()) / "rw_tts"
CACHE.mkdir(exist_ok=True)
ALLOWED = {"!rain", "!night", "!music", "!horn", "!jump", "!left", "!right", "!coin", "!speed", "!hit", "!six", "!four", "!open", "!clue"}


def push_chat(user, text):
    with LOCK:
        STATE["chat"].append({"user": str(user)[:30], "text": str(text)[:200], "ts": time.time()})
        del STATE["chat"][:-30]


def push_cmd(user, cmd):
    """Chat command from a viewer. Max 1 command per user per 4 seconds, queue max 30."""
    cmd = cmd.strip().lower().split()[0] if cmd.strip() else ""
    if cmd not in ALLOWED:
        return False
    with LOCK:
        now = time.time()
        if now - STATE["last_cmd"].get(user, 0) < 4 or len(STATE["cmds"]) >= 30:
            return False
        STATE["last_cmd"][user] = now
        STATE["cmds"].append({"cmd": cmd, "user": str(user)[:30]})
    return True


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(GAME), **k)

    def log_message(self, *a):  # quiet logs
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _json(self, obj, code=200):
        b = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        q = urllib.parse.parse_qs(u.query)
        if u.path == "/run.json":
            return self._json(STATE["plan"], 200) if STATE["plan"] else self._json({"error": "no plan"}, 404)
        if u.path == "/cmds":
            with LOCK:
                out, STATE["cmds"] = STATE["cmds"], []
            return self._json(out)
        if u.path == "/chat":
            with LOCK:
                return self._json(list(STATE["chat"]))
        if u.path == "/stats":
            return self._json(STATE["stats"])
        if u.path == "/health":
            return self._json({"ok": True, "tts": tts.available()})
        if u.path == "/tts":
            text = tts.clean((q.get("text") or [""])[0])
            if not text:
                return self._json({"error": "empty"}, 400)
            if not tts.available():
                return self._json({"error": "piper not installed"}, 503)
            wav = CACHE / (hashlib.sha1(text.encode()).hexdigest() + ".wav")
            if not wav.exists() and not tts.speak(text, str(wav)):
                return self._json({"error": "tts failed"}, 500)
            b = wav.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "audio/wav")
            self.send_header("Content-Length", str(len(b)))
            self.end_headers()
            self.wfile.write(b)
            return
        return super().do_GET()

    def do_POST(self):
        if self.path == "/event":
            try:
                n = int(self.headers.get("Content-Length", 0))
                ev = json.loads(self.rfile.read(n) or b"{}")
                with LOCK:
                    if len(STATE["events"]) < 5000:
                        STATE["events"].append(ev)
                    if ev.get("type") == "end":
                        STATE["ended"] = True
            except Exception:
                pass
            return self._json({"ok": True})
        self._json({"error": "not found"}, 404)


def start(port=8000):
    srv = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


if __name__ == "__main__":
    start()
    print("Preview: http://localhost:8000/index.html?game=bike&city=dubai&minutes=10   (Ctrl+C to stop)")
    try:
        while True:
            time.sleep(3600)
    except KeyboardInterrupt:
        pass
