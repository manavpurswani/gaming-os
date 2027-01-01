"""HTTP + WebSocket server for the TV home screen and the phone controller.

Trust model: requests from this machine (the TV UI) are trusted. Phones on the
local network can load the remote page, but must enter the PIN shown on the TV
before they can send input or call the API.
"""
from __future__ import annotations

import base64
import gzip
import hashlib
import json
import logging
import mimetypes
import os
import secrets
import socket
import struct
import threading
import time
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from . import config, devices, library

log = logging.getLogger("couchd")
WEB = Path(__file__).resolve().parent / "web"
WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"


def lan_ip() -> str:
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))  # no packet is sent; picks the outgoing interface
        return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        s.close()


# ---------- WebSocket framing (RFC 6455, text frames only) ----------

def ws_accept_key(key: str) -> str:
    return base64.b64encode(hashlib.sha1((key + WS_GUID).encode()).digest()).decode()


def ws_encode(text: str) -> bytes:
    data = text.encode()
    n = len(data)
    if n < 126:
        head = struct.pack("!BB", 0x81, n)
    elif n < 65536:
        head = struct.pack("!BBH", 0x81, 126, n)
    else:
        head = struct.pack("!BBQ", 0x81, 127, n)
    return head + data


def ws_read(rfile) -> tuple[int, bytes] | None:
    head = rfile.read(2)
    if len(head) < 2:
        return None
    b1, b2 = head
    opcode, masked, n = b1 & 0x0F, b2 & 0x80, b2 & 0x7F
    if n == 126:
        n = struct.unpack("!H", rfile.read(2))[0]
    elif n == 127:
        n = struct.unpack("!Q", rfile.read(8))[0]
    if n > 1 << 20:
        return None
    mask = rfile.read(4) if masked else b"\x00\x00\x00\x00"
    payload = bytearray(rfile.read(n))
    for i in range(len(payload)):
        payload[i] ^= mask[i % 4]
    return opcode, bytes(payload)


# ---------- Application state ----------

class App:
    def __init__(self):
        self.cfg = config.load()
        self.input = devices.Input()
        self.items: list[library.Item] = []
        self.failed_pairs: list[float] = []
        self.clients: set = set()  # live WebSocket handlers
        self.tv_front = False  # is Couch's own screen in front on the TV (so typed text can go to it)?
        self.lock = threading.Lock()
        self.port = self.cfg["port"]  # the port actually served, set by serve()
        self.host = "0.0.0.0"  # the address served, set by serve()
        self.rescan()
        threading.Thread(target=self._rescan_loop, daemon=True).start()

    # ----- phone pairing: tokens survive restarts and updates; guesses are rate-limited -----
    def new_token(self) -> str:
        tok = secrets.token_urlsafe(24)
        digest = hashlib.sha256(tok.encode()).hexdigest()
        self.cfg["tokens"] = (self.cfg.get("tokens", []) + [digest])[-20:]
        config.save(self.cfg)
        return tok

    def token_valid(self, tok: str) -> bool:
        if not tok:
            return False
        digest = hashlib.sha256(tok.encode()).hexdigest()
        return any(secrets.compare_digest(digest, d) for d in self.cfg.get("tokens", []))

    def pair_failed(self):
        now = time.time()
        self.failed_pairs = [t for t in self.failed_pairs if now - t < 300] + [now]

    def pair_lockout(self) -> int:
        """After 5 wrong PINs in 5 minutes (from anyone), pairing pauses for a minute."""
        now = time.time()
        recent = [t for t in self.failed_pairs if now - t < 300]
        if len(recent) >= 5 and now - recent[-1] < 60:
            return int(60 - (now - recent[-1])) + 1
        return 0

    def rescan(self):
        items = library.scan(self.cfg)
        with self.lock:
            self.items = items
        self.broadcast({"t": "library"})

    def _rescan_loop(self):
        while True:
            time.sleep(300)
            try:
                self.rescan()
            except Exception:  # a broken store file must never take the box down
                log.exception("rescan failed")

    def item(self, iid: str) -> library.Item | None:
        return next((i for i in self.items if i.id == iid), None)

    # Parent PIN guesses: five wrong in a row locks it for a minute.
    parent_fails = 0
    parent_locked_until = 0.0

    def parent_ok(self, pin) -> tuple[bool, str]:
        """Check the parent PIN. Returns (ok, code): ok, wrong or locked. The TV words it."""
        now = time.time()
        if now < self.parent_locked_until:
            return False, "locked"
        want = str(self.cfg.get("parent_pin") or "")
        if want and isinstance(pin, str) and secrets.compare_digest(pin, want):
            self.parent_fails = 0
            return True, "ok"
        self.parent_fails += 1
        if self.parent_fails >= 5:
            self.parent_fails = 0
            self.parent_locked_until = now + 60
            return False, "locked"
        return False, "wrong"

    def profile(self, pid: str | None) -> dict:
        ps = self.cfg["profiles"]
        return next((p for p in ps if p["id"] == pid), ps[0])

    def broadcast(self, msg: dict):
        data = ws_encode(json.dumps(msg))
        for c in list(self.clients):
            try:
                c.ws_send_raw(data)
            except OSError:
                self.clients.discard(c)

    def phones(self) -> int:
        return sum(1 for c in self.clients if getattr(c, "is_phone", False) and getattr(c, "authed", False))

    def tvs(self) -> list:
        return [c for c in list(self.clients) if getattr(c, "is_tv", False)]

    def type_text(self, text: str) -> None:
        """Phone text goes straight into Couch's screen when it's in front (accents work),
        otherwise it's typed through the virtual keyboard into whatever app is open."""
        text = text[:500]
        tvs = self.tvs()
        if self.tv_front and tvs:
            data = ws_encode(json.dumps({"t": "type", "s": text}))
            for c in tvs:
                try:
                    c.ws_send_raw(data)
                except OSError:
                    self.clients.discard(c)
        else:
            self.input.type_text(text)


APP: App | None = None

GZIP_TYPES = {".js", ".css", ".html", ".svg", ".json"}
_gz_cache: dict[tuple[str, int], bytes] = {}


def gzipped(path: Path, data: bytes) -> bytes:
    """gzip a static file once per version of it (keyed by path and modification time)."""
    key = (str(path), path.stat().st_mtime_ns)
    if key not in _gz_cache:
        if len(_gz_cache) > 64:
            _gz_cache.clear()
        _gz_cache[key] = gzip.compress(data, 6, mtime=0)
    return _gz_cache[key]

_str = lambda n: lambda v: isinstance(v, str) and len(v) <= n  # noqa: E731
_ids = lambda v: isinstance(v, list) and len(v) <= 2000 and all(isinstance(x, str) and len(x) <= 300 for x in v)  # noqa: E731

# Settings the UI may change, each with a check on what it may be set to.
SETTINGS = {
    "region": lambda v: isinstance(v, str) and len(v) == 2 and v.isalpha(),
    "tmdb_key": _str(400),
    "services": _ids,
    "cec": lambda v: isinstance(v, bool),
    "language": lambda v: v in ("auto", "en", "es"),
    "text_size": lambda v: v in (1, 1.2, 1.4),
    "button_labels": lambda v: v in ("auto", "xbox", "playstation", "nintendo", "keyboard"),
    "idle_minutes": lambda v: v in (0, 5, 10, 30),
    "hidden": _ids,
    "sounds": lambda v: isinstance(v, bool),
}


class Handler(BaseHTTPRequestHandler):
    server_version = "couchd/" + config.VERSION

    def log_message(self, fmt, *args):
        log.debug("%s %s", self.address_string(), fmt % args)

    # ----- helpers -----
    @property
    def local(self) -> bool:
        if library.DEMO and self.headers.get("X-Couch-Sim-Phone"):
            return False  # simulated box only: lets tests act as a phone on the network from this computer
        return self.client_address[0] in ("127.0.0.1", "::1", "::ffff:127.0.0.1")

    def host_ok(self) -> bool:
        """Blocks DNS rebinding: the Host header must be this box, by name or address."""
        host = (self.headers.get("Host") or "").rsplit(":", 1)[0].strip("[]").lower()
        return host in {"localhost", "127.0.0.1", "::1", lan_ip(), socket.gethostname().lower(), f"{socket.gethostname().lower()}.local"}

    def origin_ok(self) -> bool:
        """Blocks other web pages (e.g. a site open in the streaming browser) from driving the box."""
        origin = self.headers.get("Origin")
        if origin is None:
            return True  # same-origin GETs and non-browser clients
        return urllib.parse.urlparse(origin).netloc == self.headers.get("Host", "")

    def trusted(self) -> bool:
        if not (self.host_ok() and self.origin_ok()):
            return False
        return self.local or APP.token_valid(self.headers.get("X-Couch-Token", ""))

    def send_json(self, data, code=200):
        body = json.dumps(data).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def body(self) -> dict:
        """The JSON object sent with a request, or {} for anything else (bad length, not JSON, not an object)."""
        try:
            n = int(self.headers.get("Content-Length", 0) or 0)
        except ValueError:
            return {}
        if n <= 0 or n > 1 << 20:
            return {}
        try:
            data = json.loads(self.rfile.read(n))
        except (json.JSONDecodeError, UnicodeDecodeError):
            return {}
        return data if isinstance(data, dict) else {}

    def send_file(self, path: Path, cache: str = "no-cache", sandbox: bool = False):
        try:
            data = path.read_bytes()
        except OSError:
            return self.send_error(404)
        ctype = mimetypes.guess_type(str(path))[0] or "application/octet-stream"
        # Compress the UI's text files: a phone on weak Wi-Fi gets the remote about three times faster.
        gz = path.suffix in GZIP_TYPES and "gzip" in self.headers.get("Accept-Encoding", "")
        if gz:
            data = gzipped(path, data)
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        if gz:
            self.send_header("Content-Encoding", "gzip")
            self.send_header("Vary", "Accept-Encoding")
        self.send_header("X-Content-Type-Options", "nosniff")
        if sandbox:  # an SVG icon opened on its own must not run scripts as this origin
            self.send_header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox")
        self.send_header("Cache-Control", cache)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    # ----- routing -----
    def do_GET(self):
        if not self.host_ok():
            return self.send_error(403)
        url = urllib.parse.urlparse(self.path)
        q = dict(urllib.parse.parse_qsl(url.query))
        p = url.path
        if p == "/ws":
            return self.websocket()
        if p.startswith("/api/"):
            if p == "/api/pair":  # phones exchange the PIN for a token
                return self.send_json({"error": "use POST"}, 405)
            if not self.trusted():
                return self.send_json({"error": "Enter the PIN shown on the TV first."}, 401)
            return self.api_get(p, q)
        return self.static(p)

    def do_POST(self):
        if not (self.host_ok() and self.origin_ok()):
            return self.send_json({"error": "forbidden"}, 403)
        if (self.headers.get("Content-Type") or "").split(";")[0].strip() != "application/json":
            return self.send_json({"error": "JSON only"}, 415)  # no simple cross-site form posts
        p = urllib.parse.urlparse(self.path).path
        if p == "/api/pair":
            b = self.body()
            wait = APP.pair_lockout()
            if wait:
                return self.send_json({"error": f"Too many tries. Wait {wait} seconds."}, 429)
            if secrets.compare_digest(str(b.get("pin", "")).strip(), APP.cfg["pin"]):
                return self.send_json({"token": APP.new_token()})
            APP.pair_failed()
            return self.send_json({"error": "That PIN doesn't match the one on the TV."}, 403)
        if not self.trusted():
            return self.send_json({"error": "Enter the PIN shown on the TV first."}, 401)
        return self.api_post(p, self.body())

    def static(self, p: str):
        if not WEB.exists():
            body = b"Couch UI isn't built. Run: cd ui && npm install && npm run build"
            self.send_response(503)
            self.send_header("Content-Type", "text/plain")
            self.end_headers()
            return self.wfile.write(body)
        target = (WEB / p.lstrip("/")).resolve()
        if WEB.resolve() not in target.parents and target != WEB.resolve():
            return self.send_error(404)
        if target.is_file():
            return self.send_file(target, "public, max-age=31536000, immutable" if "/assets/" in p else "no-cache")
        return self.send_file(WEB / "index.html")  # SPA routes: /, /remote, /settings…

    # ----- API -----
    def api_get(self, p: str, q: dict):
        a = APP
        if p == "/api/state":
            data = {
                "version": config.VERSION,
                "demo": library.DEMO,
                "settings": config.public(a.cfg),
                "input": a.input.available,
                "cec": devices.cec_backend(),
                "remote_url": remote_url(a.host, a.port),
                "phones": a.phones(),
                "vacuumtube": library._flatpak_has(library.VACUUMTUBE),
            }
            if self.local:
                data["pin"] = a.cfg["pin"]
            return self.send_json(data)
        if p == "/api/library":
            prof = a.profile(q.get("profile"))
            items = [i.public() for i in a.items]
            recent_ids = [r["id"] for r in sorted(prof.get("recent", []), key=lambda r: -r["at"])]
            by_id = {i["id"]: i for i in items}
            recent = [by_id[r] for r in recent_ids if r in by_id]
            # Then Steam's own play history, so a new profile's Continue row isn't empty.
            seen = {i["id"] for i in recent}
            recent += [i for i in sorted(items, key=lambda i: -i["last_played"]) if i["kind"] == "game" and i["last_played"] and i["id"] not in seen]
            return self.send_json({"items": items, "recent": recent[:10], "favorites": prof.get("favorites", [])})
        if p == "/api/search":
            return self.send_json({"owned": library.search_owned(q.get("q", "")[:200], a.items)})
        if p == "/api/watch":
            enabled = a.cfg.get("services", [])
            return self.send_json(library.where_to_watch(q.get("q", "")[:200], a.cfg.get("tmdb_key", ""), a.cfg.get("region", "US"), enabled))
        if p == "/api/update":
            return self.send_json(config.update_status())
        if p == "/api/art":
            # Only files the scanners found as cover art for a known item; never a path from the request.
            it = a.item(q.get("id", ""))
            path = {"hero": it.hero_path, "logo": it.logo_path}.get(q.get("kind", ""), it.art_path) if it else ""
            if not path:
                return self.send_error(404)
            return self.send_file(Path(path), "public, max-age=86400", sandbox=True)
        if p == "/api/sim" and library.DEMO and self.local:
            log_file = Path(os.environ.get("COUCH_SIM_LOG", "/nonexistent"))
            calls = log_file.read_text().splitlines()[-100:] if log_file.exists() else []
            return self.send_json({"calls": calls, "input": a.input.recent()})
        return self.send_json({"error": "not found"}, 404)

    def api_post(self, p: str, b: dict):
        a = APP
        if p == "/api/launch":
            it = a.item(str(b.get("id", "")))
            if not it:
                return self.send_json({"ok": False, "message": "Not found. Try rescanning the library."}, 404)
            prof = a.profile(b.get("profile"))
            if prof.get("kid") and it.id not in prof.get("allowed", []):
                return self.send_json({"ok": False, "code": "kid_blocked", "message": "This profile can't open that. A grown-up can add it in Settings."}, 403)
            ok = library.launch(it)
            prof["recent"] = [r for r in prof.get("recent", []) if r["id"] != it.id][:19]
            prof["recent"].insert(0, {"id": it.id, "at": int(time.time())})
            config.save(a.cfg)
            return self.send_json({"ok": ok, "demo": not ok and library.DEMO})
        if p == "/api/rescan":
            a.rescan()
            return self.send_json({"ok": True, "count": len(a.items)})
        if p == "/api/settings":
            for k, v in b.items():
                check = SETTINGS.get(k)
                if check and check(v):
                    a.cfg[k] = v
            # The browser runs as a command, so only known browsers are accepted.
            if "browser" in b and b["browser"] in library.ALLOWED_BROWSERS:
                a.cfg["browser"] = b["browser"]
            if b.get("new_pin"):
                a.cfg["pin"] = f"{secrets.randbelow(1000000):06d}"
                a.cfg["tokens"] = []
                a.input.forget_waiting()
            config.save(a.cfg)
            if "services" in b or "browser" in b:
                a.rescan()
            a.broadcast({"t": "settings"})
            return self.send_json({"ok": True, "settings": config.public(a.cfg)})
        if p == "/api/parent":
            act = b.get("action")
            pin = b.get("pin")
            if act == "check":
                ok, code = a.parent_ok(pin)
                return self.send_json({"ok": ok, "code": code}, 200 if ok else 403)
            if act == "set":
                if a.cfg.get("parent_pin"):
                    ok, code = a.parent_ok(b.get("current"))
                    if not ok:
                        return self.send_json({"ok": False, "code": code}, 403)
                if not (isinstance(pin, str) and len(pin) == 4 and pin.isdigit() and pin.isascii()):
                    return self.send_json({"ok": False, "code": "bad_pin", "message": "The parent PIN is 4 digits."}, 400)
                a.cfg["parent_pin"] = pin
                config.save(a.cfg)
                a.broadcast({"t": "settings"})
                return self.send_json({"ok": True})
            return self.send_json({"error": "unknown action"}, 400)
        if p == "/api/profiles":
            ps = a.cfg["profiles"]
            act = b.get("action")
            target = next((x for x in ps if x["id"] == b.get("id")), None)
            # Kid settings, and removing a kid profile, need the parent PIN.
            if act in ("kid", "allow") or (act in ("delete", "rename") and target and target.get("kid")):
                if not a.cfg.get("parent_pin"):
                    return self.send_json({"ok": False, "code": "unset", "message": "Set a parent PIN first."}, 400)
                ok, code = a.parent_ok(b.get("parent"))
                if not ok:
                    return self.send_json({"ok": False, "code": code}, 403)
            if act == "kid" and target:
                target["kid"] = bool(b.get("on"))
                target.setdefault("allowed", [])
            elif act == "allow" and target and _ids(b.get("items")):
                target["allowed"] = list(dict.fromkeys(b["items"]))
            elif act == "add":
                pid = "p" + secrets.token_hex(3)
                ps.append({"id": pid, "name": str(b.get("name", "Player"))[:24] or "Player", "color": config.PROFILE_COLORS[len(ps) % len(config.PROFILE_COLORS)], "favorites": []})
            elif act == "rename":
                a.profile(b.get("id"))["name"] = str(b.get("name", ""))[:24] or "Player"
            elif act == "delete" and len(ps) > 1:
                a.cfg["profiles"] = [x for x in ps if x["id"] != b.get("id")]
            elif act == "favorite":
                prof = a.profile(b.get("id"))
                fav = prof.setdefault("favorites", [])
                item = b.get("item")
                prof["favorites"] = [f for f in fav if f != item] if item in fav else [item, *fav]
            config.save(a.cfg)
            return self.send_json({"ok": True, "profiles": a.cfg["profiles"]})
        if p == "/api/power":
            return self.send_json(devices.power(str(b.get("action")), bool(a.cfg.get("cec", True))))
        if p == "/api/cec":
            return self.send_json(devices.cec(str(b.get("action"))))
        if p == "/api/update":
            return self.send_json(config.apply_update())
        if p == "/api/input":  # same messages as the WebSocket, for simple clients
            if b.get("t") == "text":
                a.type_text(str(b.get("s", "")))
            else:
                a.input.handle(b)
            return self.send_json({"ok": True})
        return self.send_json({"error": "not found"}, 404)

    # ----- WebSocket -----
    def ws_send_raw(self, data: bytes):
        with self.ws_lock:
            self.wfile.write(data)
            self.wfile.flush()

    def websocket(self):
        if not (self.host_ok() and self.origin_ok()):
            return self.send_error(403)
        key = self.headers.get("Sec-WebSocket-Key")
        if not key or "websocket" not in self.headers.get("Upgrade", "").lower():
            return self.send_error(400)
        self.send_response(101, "Switching Protocols")
        self.send_header("Upgrade", "websocket")
        self.send_header("Connection", "Upgrade")
        self.send_header("Sec-WebSocket-Accept", ws_accept_key(key))
        self.end_headers()
        self.wfile.flush()
        self.ws_lock = threading.Lock()
        self.is_phone = False
        self.is_tv = False
        self.held: dict = {}
        self.slot: int | None = None
        owner = ""
        self.authed = self.local
        APP.clients.add(self)
        try:
            while True:
                frame = ws_read(self.rfile)
                if frame is None:
                    break
                op, payload = frame
                if op == 0x8:
                    break
                if op == 0x9:
                    with self.ws_lock:
                        self.wfile.write(struct.pack("!BB", 0x8A, len(payload[:125])) + payload[:125])
                    continue
                if op != 0x1:
                    continue
                try:
                    msg = json.loads(payload)
                except (json.JSONDecodeError, UnicodeDecodeError):
                    continue
                if not isinstance(msg, dict):
                    continue
                t = msg.get("t")
                if t == "hello":
                    token = str(msg.get("token", ""))
                    if APP.token_valid(token):
                        self.authed = True
                        owner = hashlib.sha256(token.encode()).hexdigest()
                    self.is_phone = msg.get("role") == "phone"
                    self.is_tv = msg.get("role") == "tv" and self.local
                    if self.is_phone and owner and owner in APP.input.owners:
                        self.slot = APP.input.claim(owner)  # reconnected within the grace period: same controller
                    self.ws_send_raw(ws_encode(json.dumps({"t": "welcome", "authed": self.authed, "input": APP.input.available, "player": self.slot})))
                    if self.is_phone and self.authed:
                        APP.broadcast({"t": "phones", "n": APP.phones(), "joined": True})
                    continue
                if t == "front" and self.is_tv:
                    APP.tv_front = bool(msg.get("front"))
                    continue
                if not self.authed:
                    continue
                if t == "text":
                    APP.type_text(str(msg.get("s", "")))
                    continue
                if t in ("btn", "dpad", "axis") and self.slot is None:
                    self.slot = APP.input.claim(owner or f"conn-{id(self)}")
                    if self.slot is None:
                        continue  # four phone controllers already
                    self.ws_send_raw(ws_encode(json.dumps({"t": "player", "n": self.slot})))
                APP.input.handle(msg, self.held, self.slot or 1)
        except (OSError, ValueError, struct.error):
            pass
        finally:
            # A phone that drops mid-press must not leave a button or stick held down.
            if self.slot is not None:
                APP.input.release(self.held, self.slot)
                APP.input.let_go(owner or f"conn-{id(self)}", 0 if not owner else devices.PAD_GRACE)
            APP.clients.discard(self)
            if self.is_tv and not APP.tvs():
                APP.tv_front = False
            if self.is_phone:
                APP.broadcast({"t": "phones", "n": APP.phones()})
        self.close_connection = True


LOOPBACK = {"127.0.0.1", "::1", "localhost"}


def remote_url(host: str, port: int) -> str:
    """Where phones should go. Bound to loopback only (the simulated box), phones on the network can't reach it, so say so honestly."""
    return f"http://{'127.0.0.1' if host in LOOPBACK else lan_ip()}:{port}/remote"


def serve(port: int | None = None, host: str = "0.0.0.0"):
    global APP
    APP = App()
    port = port or APP.cfg["port"]
    APP.port = port
    APP.host = host
    httpd = ThreadingHTTPServer((host, port), Handler)
    httpd.daemon_threads = True
    if host in LOOPBACK:
        log.info("Couch %s on http://127.0.0.1:%s (TV) and http://127.0.0.1:%s/remote (phone remote, this computer only: bound to %s, so phones on the network can't connect)", config.VERSION, port, port, host)
    else:
        log.info("Couch %s on http://localhost:%s (TV) and http://%s:%s/remote (phones)", config.VERSION, port, lan_ip(), port)
    if not APP.input.available:
        log.warning("Phone controller is in log-only mode: /dev/uinput isn't writable. Run install.sh to add the udev rule.")
    try:
        httpd.serve_forever()
    finally:
        APP.input.close()
