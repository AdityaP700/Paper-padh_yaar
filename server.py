"""Serve the player and the "ask a doubt" API. The Sarvam key stays on this server.

    python server.py            then open http://localhost:8000

Money guard: MAX_PER_DAY paid actions for everyone together (the real cap), and MAX_PER_HOUR
per visitor so one person cannot use it all. Counts are kept in memory and reset on restart.
"""

import base64
import json
import os
import re
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from app import doubt, sarvam
from app.config import ROOT, env

WEB = str(ROOT / "web")
MAX_PER_HOUR = int(env("ASK_PER_HOUR", "15"))
MAX_PER_DAY = int(env("ASK_PER_DAY", "150"))
MAX_BODY = 2_000_000
TYPES = {"audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "mp4", "audio/wav": "wav"}

lock = threading.Lock()
visits, day = {}, []


def allowed(who, now=None):
    """Count one paid action. False when this visitor, or everyone today, is over the cap."""
    now = now or time.time()
    with lock:
        day[:] = [t for t in day if now - t < 86400]
        mine = [t for t in visits.get(who, []) if now - t < 3600]
        ok = len(day) < MAX_PER_DAY and len(mine) < MAX_PER_HOUR
        if ok:
            day.append(now)
            mine.append(now)
        visits[who] = mine
        return ok


def field(body, name, limit, required=True):
    value = body.get(name, "")
    if not isinstance(value, str) or len(value) > limit or (required and not value.strip()):
        raise ValueError(name)
    return " ".join(value.split())


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kw):
        super().__init__(*args, directory=WEB, **kw)

    def reply(self, code, data):
        out = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(out)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(out)

    def list_directory(self, path):
        self.send_error(404)

    def do_GET(self):
        if self.path == "/api/health":
            return self.reply(200, {"ask": bool(env("SARVAM_API_KEY"))})
        # Phones ask for audio in pieces (Range), which the standard server does not do.
        part = re.fullmatch(r"bytes=(\d+)-(\d*)", self.headers.get("Range", ""))
        path = self.translate_path(self.path)
        if not part or not os.path.isfile(path):
            return super().do_GET()
        size = os.path.getsize(path)
        start = int(part.group(1))
        end = min(int(part.group(2) or size - 1), size - 1)
        if start > end:
            return self.send_error(416)
        self.send_response(206)
        self.send_header("Content-Type", self.guess_type(path))
        self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.send_header("Content-Length", str(end - start + 1))
        self.send_header("Accept-Ranges", "bytes")
        self.end_headers()
        with open(path, "rb") as f:
            f.seek(start)
            self.wfile.write(f.read(end - start + 1))

    def do_POST(self):
        if self.path not in ("/api/ask", "/api/grade", "/api/hear"):
            return self.reply(404, {"error": "Not found."})
        # A JSON content type cannot be sent by another website's form.
        if not self.headers.get("Content-Type", "").startswith("application/json"):
            return self.reply(415, {"error": "Send JSON."})
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= MAX_BODY:
                return self.reply(413, {"error": "That is too long."})
            body = json.loads(self.rfile.read(length))
            calm = body.get("calm") is True
            if self.path == "/api/ask":
                args = (field(body, "question", 300), field(body, "current", 800, False), calm)
                work = lambda: doubt.ask(*args)
            elif self.path == "/api/grade":
                args = (field(body, "check", 250), field(body, "reply", 300), calm)
                work = lambda: doubt.grade(*args)
            else:
                mime = field(body, "mime", 60).split(";")[0]
                audio = base64.b64decode(field(body, "audio", MAX_BODY), validate=True)
                name = "doubt." + TYPES[mime]
                work = lambda: {"text": sarvam.transcribe(audio, name, mime)[:300]}
        except (ValueError, KeyError, AttributeError, TypeError):
            return self.reply(400, {"error": "I could not read that request."})

        who = self.headers.get("X-Forwarded-For", self.client_address[0]).split(",")[0].strip()
        if not allowed(who):
            return self.reply(429, {"error": "The question limit is reached for now. The paper still plays."})
        try:
            self.reply(200, work())
        except (Exception, SystemExit) as e:  # SystemExit: no key or no credits
            print(f"{self.path} failed: {type(e).__name__}", flush=True)  # never the message
            self.reply(502, {"error": "I could not get an answer just now. Try again later."})


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8000"))
    host = "0.0.0.0" if "PORT" in os.environ else "127.0.0.1"
    print(f"Paper Padh, Yaar on http://localhost:{port}")
    ThreadingHTTPServer((host, port), Handler).serve_forever()
