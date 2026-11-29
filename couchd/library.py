"""Everything you can open from the home screen: games from every store, streaming
services, music and apps. Read-only scanners plus a launcher and a search.
"""
from __future__ import annotations

import difflib
import glob
import json
import os
import re
import shutil
import sqlite3
import subprocess
import time
import urllib.parse
import urllib.request
from dataclasses import asdict, dataclass, field
from pathlib import Path

from . import vdf
from . import agent

HOME = Path.home()
DEMO = os.environ.get("COUCH_DEMO") == "1"


@dataclass
class Item:
    id: str  # "steam:570", "heroic:legendary:Fortnite", "service:netflix", "flatpak:com.spotify.Client"
    kind: str  # game | watch | music | app
    source: str  # steam | shortcut | heroic | lutris | service | flatpak | demo
    title: str
    art: str = ""  # URL the UI can load (local via /api/art/..., or remote)
    color: str = ""  # tile colour when there's no art
    last_played: int = 0  # epoch seconds
    launch: list = field(default_factory=list)  # argv, never shown to the UI
    note: str = ""

    def public(self) -> dict:
        d = asdict(self)
        d.pop("launch")
        return d


# Steam tools that show up as "installed apps" but aren't games.
STEAM_TOOLS = re.compile(r"^(Proton|Steam Linux Runtime|Steamworks Common Redistributables|SteamVR|Steam Audio)", re.I)


# ---------- Steam ----------

def steam_roots() -> list[Path]:
    candidates = [
        HOME / ".local/share/Steam",
        HOME / ".steam/steam",
        HOME / ".var/app/com.valvesoftware.Steam/.local/share/Steam",
        HOME / "Library/Application Support/Steam",
    ]
    seen, out = set(), []
    for c in candidates:
        try:
            r = c.resolve()
        except OSError:
            continue
        if r.exists() and r not in seen:
            seen.add(r)
            out.append(r)
    return out


def steam_library_paths(root: Path) -> list[Path]:
    paths = [root]
    lf = root / "steamapps/libraryfolders.vdf"
    if lf.exists():
        data = vdf.loads(lf.read_text(errors="replace"))
        folders = vdf.get_ci(data, "libraryfolders") or {}
        for v in folders.values():
            p = v.get("path") if isinstance(v, dict) else v
            if p and Path(p) not in paths:
                paths.append(Path(p))
    return paths


def steam_last_played(root: Path) -> dict[str, int]:
    """appid -> LastPlayed, from the most recently used Steam account on this machine."""
    best: dict[str, int] = {}
    for cfg in glob.glob(str(root / "userdata/*/config/localconfig.vdf")):
        try:
            data = vdf.loads(Path(cfg).read_text(errors="replace"))
        except OSError:
            continue
        apps = vdf.get_ci(data, "UserLocalConfigStore", "Software", "Valve", "Steam", "apps") or vdf.get_ci(data, "UserLocalConfigStore", "Software", "Valve", "Steam", "Apps") or {}
        for appid, info in apps.items():
            if isinstance(info, dict) and str(info.get("LastPlayed", "0")).isdigit():
                best[appid] = max(best.get(appid, 0), int(info["LastPlayed"]))
    return best


def steam_art(root: Path, appid: str) -> Path | None:
    cache = root / "appcache/librarycache"
    for pattern in (f"{appid}/library_600x900.jpg", f"{appid}/*/library_600x900.jpg", f"{appid}_library_600x900.jpg"):
        hits = glob.glob(str(cache / pattern))
        if hits:
            return Path(hits[0])
    return None


def steam_command(url: str) -> list:
    if shutil.which("steam"):
        return ["steam", url]
    if shutil.which("flatpak") and _flatpak_has("com.valvesoftware.Steam"):
        return ["flatpak", "run", "com.valvesoftware.Steam", url]
    return ["xdg-open", url]


def steam_games() -> list[Item]:
    items: list[Item] = []
    for root in steam_roots():
        played = steam_last_played(root)
        for lib in steam_library_paths(root):
            for acf in glob.glob(str(lib / "steamapps/appmanifest_*.acf")):
                try:
                    st = vdf.get_ci(vdf.loads(Path(acf).read_text(errors="replace")), "AppState") or {}
                except OSError:
                    continue
                appid, name = str(st.get("appid", "")), st.get("name", "")
                if not appid or not name or STEAM_TOOLS.match(name):
                    continue
                art = f"/api/art/steam/{appid}" if steam_art(root, appid) else f"https://cdn.cloudflare.steamstatic.com/steam/apps/{appid}/library_600x900.jpg"
                items.append(Item(f"steam:{appid}", "game", "steam", name, art=art, last_played=played.get(appid, 0), launch=steam_command(f"steam://rungameid/{appid}")))
        items.extend(steam_shortcuts(root, played))
    return _dedupe(items)


def shortcut_files(root: Path) -> list[Path]:
    return [Path(p) for p in glob.glob(str(root / "userdata/*/config/shortcuts.vdf"))]


def steam_shortcuts(root: Path, played: dict[str, int]) -> list[Item]:
    out = []
    for f in shortcut_files(root):
        try:
            data = vdf.binary_loads(f.read_bytes())
        except (OSError, ValueError):
            continue
        for sc in (vdf.get_ci(data, "shortcuts") or {}).values():
            name = vdf.get_ci(sc, "AppName") or ""
            appid = vdf.get_ci(sc, "appid")
            if not name or appid is None or name == "Couch":
                continue
            gid = vdf.shortcut_rungameid(int(appid))
            out.append(Item(f"shortcut:{appid & 0xFFFFFFFF}", "game", "shortcut", name, color="#3a3f4b", last_played=int(vdf.get_ci(sc, "LastPlayTime") or 0), launch=steam_command(f"steam://rungameid/{gid}")))
    return out


# ---------- Heroic (Epic, GOG, Amazon) ----------

def heroic_dirs() -> list[Path]:
    return [p for p in (HOME / ".config/heroic", HOME / ".var/app/com.heroicgameslauncher.hgl/config/heroic") if p.exists()]


def heroic_games() -> list[Item]:
    items: list[Item] = []
    for d in heroic_dirs():
        epic = d / "legendaryConfig/legendary/installed.json"
        if epic.exists():
            try:
                for app, info in json.loads(epic.read_text()).items():
                    items.append(Item(f"heroic:legendary:{app}", "game", "heroic", info.get("title", app), color="#2a2a2a", launch=["xdg-open", f"heroic://launch?appName={urllib.parse.quote(app)}&runner=legendary"], note="Epic Games"))
            except (OSError, json.JSONDecodeError, AttributeError):
                pass
        gog_installed = d / "gog_store/installed.json"
        if gog_installed.exists():
            titles = {}
            lib = d / "store_cache/gog_library.json"
            if lib.exists():
                try:
                    for g in json.loads(lib.read_text()).get("games", []):
                        titles[str(g.get("app_name"))] = g.get("title")
                except (OSError, json.JSONDecodeError, AttributeError):
                    pass
            try:
                for g in json.loads(gog_installed.read_text()).get("installed", []):
                    app = str(g.get("appName"))
                    items.append(Item(f"heroic:gog:{app}", "game", "heroic", titles.get(app) or app, color="#5c2d91", launch=["xdg-open", f"heroic://launch?appName={app}&runner=gog"], note="GOG"))
            except (OSError, json.JSONDecodeError, AttributeError):
                pass
    return items


# ---------- Lutris ----------

def lutris_games() -> list[Item]:
    items = []
    for db in (HOME / ".local/share/lutris/pga.db", HOME / ".var/app/net.lutris.Lutris/data/lutris/pga.db"):
        if not db.exists():
            continue
        try:
            con = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
            for gid, name, last in con.execute("SELECT id, name, COALESCE(lastplayed, 0) FROM games WHERE installed = 1"):
                cmd = ["lutris", f"lutris:rungameid/{gid}"] if shutil.which("lutris") else ["flatpak", "run", "net.lutris.Lutris", f"lutris:rungameid/{gid}"]
                items.append(Item(f"lutris:{gid}", "game", "lutris", name, color="#ff9900", last_played=int(last or 0), launch=cmd))
            con.close()
        except sqlite3.Error:
            pass
    return items


# ---------- Flatpak apps ----------

_flatpak_cache: dict[str, str] | None = None


def flatpak_apps() -> dict[str, str]:
    global _flatpak_cache
    if _flatpak_cache is None:
        _flatpak_cache = {}
        if shutil.which("flatpak"):
            try:
                out = subprocess.run(["flatpak", "list", "--app", "--columns=application,name"], capture_output=True, text=True, timeout=10).stdout
                for line in out.splitlines():
                    parts = line.split("\t")
                    if len(parts) >= 2:
                        _flatpak_cache[parts[0]] = parts[1]
            except (OSError, subprocess.TimeoutExpired):
                pass
    return _flatpak_cache


def _flatpak_has(app: str) -> bool:
    return app in flatpak_apps()


APP_KINDS = {
    "com.spotify.Client": "music",
    "io.github.mimbrero.WhatsAppDesktop": "app",
    "tv.kodi.Kodi": "watch",
    "tv.plex.PlexHTPC": "watch",
    "com.github.iwalton3.jellyfin-media-player": "watch",
    "com.moonlight_stream.Moonlight": "game",
    "com.github.Matoking.protontricks": "",
    "com.valvesoftware.Steam": "",
    "com.heroicgameslauncher.hgl": "app",
    "net.lutris.Lutris": "app",
    "org.libretro.RetroArch": "game",
    "com.discordapp.Discord": "app",
}


def flatpak_items() -> list[Item]:
    out = []
    for app, name in flatpak_apps().items():
        kind = APP_KINDS.get(app, "app")
        if not kind or app in BROWSERS_FLATPAK:
            continue
        out.append(Item(f"flatpak:{app}", kind, "flatpak", name, color="#2e3440", launch=["flatpak", "run", app]))
    return out


# ---------- Streaming services (in a browser, full screen) ----------

TV_UA = "Mozilla/5.0 (SMART-TV; Linux; Tizen 6.0) AppleWebKit/538.1 (KHTML, like Gecko) Version/6.0 TV Safari/538.1"

SERVICES = {
    "netflix": ("Netflix", "watch", "https://www.netflix.com/browse", "#b20710"),
    "youtube": ("YouTube", "watch", "https://www.youtube.com/tv", "#cc0000"),
    "prime": ("Prime Video", "watch", "https://www.primevideo.com", "#0f79af"),
    "disney": ("Disney+", "watch", "https://www.disneyplus.com", "#113ccf"),
    "max": ("Max", "watch", "https://play.max.com", "#002be7"),
    "appletv": ("Apple TV+", "watch", "https://tv.apple.com", "#1d1d1f"),
    "paramount": ("Paramount+", "watch", "https://www.paramountplus.com", "#0064ff"),
    "hulu": ("Hulu", "watch", "https://www.hulu.com", "#1ce783"),
    "crunchyroll": ("Crunchyroll", "watch", "https://www.crunchyroll.com", "#f47521"),
    "twitch": ("Twitch", "watch", "https://www.twitch.tv", "#6441a5"),
    "plex": ("Plex", "watch", "https://app.plex.tv", "#1f2326"),
    "spotify": ("Spotify", "music", "https://open.spotify.com", "#1db954"),
    "ytmusic": ("YouTube Music", "music", "https://music.youtube.com", "#ff0000"),
}

# TMDB / JustWatch provider names -> our service ids
PROVIDER_IDS = {
    "netflix": "netflix", "netflix basic with ads": "netflix", "amazon prime video": "prime", "amazon prime video with ads": "prime",
    "disney plus": "disney", "max": "max", "hbo max": "max", "youtube": "youtube", "youtube premium": "youtube", "apple tv plus": "appletv",
    "apple tv+": "appletv", "paramount plus": "paramount", "paramount+": "paramount", "hulu": "hulu", "crunchyroll": "crunchyroll", "plex": "plex", "twitch": "twitch",
}

BROWSERS_FLATPAK = ["com.google.Chrome", "org.chromium.Chromium", "com.microsoft.Edge", "com.brave.Browser", "org.mozilla.firefox"]
BROWSERS_BIN = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "brave-browser", "firefox"]


ALLOWED_BROWSERS = ["auto", *BROWSERS_FLATPAK, *BROWSERS_BIN]


def browser_command(choice: str = "auto") -> list | None:
    """argv prefix for a browser that can open a URL full screen. Only known browsers, never a free-form command."""
    if choice in BROWSERS_FLATPAK and _flatpak_has(choice):
        return ["flatpak", "run", choice]
    if choice in BROWSERS_BIN and shutil.which(choice):
        return [choice]
    for app in BROWSERS_FLATPAK:
        if _flatpak_has(app):
            return ["flatpak", "run", app]
    for b in BROWSERS_BIN:
        if shutil.which(b):
            return [b]
    return None


def browser_launch(url: str, choice: str = "auto", tv_ua: bool = False) -> list:
    base = browser_command(choice)
    if not base:
        return ["xdg-open", url]
    if "firefox" in " ".join(base):
        return [*base, "--kiosk", url]
    extra = [f"--user-agent={TV_UA}"] if tv_ua else []
    return [*base, f"--app={url}", "--kiosk", "--start-fullscreen", "--no-first-run", *extra]


def service_items(enabled: list[str], browser: str) -> list[Item]:
    out = []
    for sid in enabled:
        if sid not in SERVICES:
            continue
        name, kind, url, color = SERVICES[sid]
        if sid == "spotify" and _flatpak_has("com.spotify.Client"):
            continue  # the native app is listed from flatpak instead
        out.append(Item(f"service:{sid}", kind, "service", name, color=color, launch=browser_launch(url, browser, tv_ua=sid == "youtube")))
    return out


# ---------- Demo library (COUCH_DEMO=1, for development without a games PC) ----------

DEMO_GAMES = [
    ("570", "Dota 2", 3), ("730", "Counter-Strike 2", 30), ("620", "Portal 2", 300), ("1145360", "Hades", 1),
    ("413150", "Stardew Valley", 50), ("504230", "Celeste", 900), ("367520", "Hollow Knight", 120), ("252950", "Rocket League", 7),
    ("1086940", "Baldur's Gate 3", 2), ("2379780", "Balatro", 15),
]


def demo_items() -> list[Item]:
    now = int(time.time())
    out = [Item(f"steam:{a}", "game", "demo", n, art=f"https://cdn.cloudflare.steamstatic.com/steam/apps/{a}/library_600x900.jpg", last_played=now - h * 3600, launch=[], note="demo") for a, n, h in DEMO_GAMES]
    out.append(Item("heroic:legendary:demo", "game", "demo", "Alan Wake 2", color="#2a2a2a", note="Epic Games (demo)"))
    return out


# ---------- Everything ----------

def _dedupe(items: list[Item]) -> list[Item]:
    seen, out = set(), []
    for i in items:
        if i.id not in seen:
            seen.add(i.id)
            out.append(i)
    return out


def scan(cfg: dict) -> list[Item]:
    global _flatpak_cache
    _flatpak_cache = None
    if DEMO:
        items = demo_items()
    else:
        items = steam_games() + heroic_games() + lutris_games()
    items += service_items(cfg.get("services", []), cfg.get("browser", "auto"))
    items += [] if DEMO else flatpak_items()
    return _dedupe(items)


def launch(item: Item) -> bool:
    if not item.launch:
        return False
    # In Gaming Mode the agent inside Couch's Steam process starts it, so the TV shows it.
    if agent.send(list(item.launch)):
        return True
    subprocess.Popen(item.launch, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    return True


# ---------- Search ----------

def _norm(s: str) -> str:
    s = s.lower().replace("&", "and")
    s = re.sub(r"[^a-z0-9 ]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def score(query: str, title: str) -> float:
    q, t = _norm(query), _norm(title)
    if not q:
        return 0.0
    if q == t:
        return 1.0
    if t.startswith(q) or f" {q}" in f" {t}":
        return 0.9
    words = q.split()
    if words and all(w in t.split() or any(tw.startswith(w) for tw in t.split()) for w in words):
        return 0.8
    return difflib.SequenceMatcher(None, q, t).ratio() * 0.85


def search_owned(query: str, items: list[Item], limit: int = 12) -> list[dict]:
    ranked = sorted(((score(query, i.title), i) for i in items), key=lambda x: -x[0])
    return [dict(i.public(), score=round(s, 2)) for s, i in ranked if s >= 0.6][:limit]


def where_to_watch(query: str, key: str, region: str, enabled: list[str], timeout: float = 6.0) -> dict:
    """Streaming availability from TMDB (data by JustWatch). Needs a free TMDB API key."""
    if not key:
        return {"configured": False, "fallback": f"https://www.justwatch.com/{region.lower()}/search?q={urllib.parse.quote(query)}"}

    def get(path: str, params: dict) -> dict:
        q = dict(params)
        headers = {"Accept": "application/json"}
        if len(key) > 40:  # v4 read access token
            headers["Authorization"] = f"Bearer {key}"
        else:
            q["api_key"] = key
        url = f"https://api.themoviedb.org/3{path}?{urllib.parse.urlencode(q)}"
        with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=timeout) as r:
            return json.loads(r.read())

    try:
        found = get("/search/multi", {"query": query, "include_adult": "false"}).get("results", [])
    except Exception as e:  # network down, bad key: say so rather than pretend
        return {"configured": True, "error": f"Couldn't reach TMDB: {e}"}
    out = []
    for r in [x for x in found if x.get("media_type") in ("movie", "tv")][:5]:
        try:
            prov = get(f"/{r['media_type']}/{r['id']}/watch/providers", {}).get("results", {}).get(region.upper(), {})
        except Exception:
            prov = {}
        offers = []
        for kind in ("flatrate", "free", "ads", "rent", "buy"):
            for p in prov.get(kind, []):
                sid = PROVIDER_IDS.get(p.get("provider_name", "").lower())
                offers.append({"provider": p.get("provider_name"), "kind": kind, "service": sid, "on_this_box": bool(sid and sid in enabled)})
        out.append({
            "title": r.get("title") or r.get("name"),
            "year": (r.get("release_date") or r.get("first_air_date") or "")[:4],
            "type": r["media_type"],
            "poster": f"https://image.tmdb.org/t/p/w342{r['poster_path']}" if r.get("poster_path") else "",
            "offers": offers,
            "link": prov.get("link", ""),
        })
    return {"configured": True, "region": region.upper(), "results": out}
