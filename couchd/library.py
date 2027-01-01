"""Everything you can open from the home screen: games from every store, streaming
services, music and apps. Read-only scanners plus a launcher and a search.
"""
from __future__ import annotations

import difflib
import glob
import hashlib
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
# A simulated box (python3 -m couchd sim): fake stores and fake system tools, real scanners.
DEMO = os.environ.get("COUCH_SIM") == "1"


@dataclass
class Item:
    id: str  # "steam:570", "heroic:legendary:Fortnite", "service:netflix", "flatpak:com.spotify.Client"
    kind: str  # game | watch | music | app
    source: str  # steam | shortcut | heroic | lutris | service | flatpak | demo
    title: str
    art: str = ""  # URL the UI can load (local via /api/art?id=..., or remote)
    color: str = ""  # tile colour when there's no art
    last_played: int = 0  # epoch seconds
    launch: list = field(default_factory=list)  # argv, never shown to the UI
    note: str = ""
    art_path: str = ""  # local cover file, served by /api/art; never shown to the UI
    art_style: str = ""  # "" for cover art that fills the tile, "icon" for an app icon shown small
    hero: str = ""  # wide backdrop art with no text in it (Steam's library hero), URL like art
    logo: str = ""  # the game's logo on a transparent background, URL like art
    playtime: int = 0  # minutes, when the store records it
    hero_path: str = ""  # local files, served by /api/art; never shown to the UI
    logo_path: str = ""

    def public(self) -> dict:
        d = asdict(self)
        d.pop("launch")
        for k in ("art_path", "hero_path", "logo_path"):
            d.pop(k)
        return d

    def with_art(self, path: Path | None) -> "Item":
        """Uses a local cover file when there is one."""
        if path:
            self.art_path = str(path)
            self.art = f"/api/art?id={urllib.parse.quote(self.id, safe='')}"
        return self

    def with_hero_logo(self, hero: Path | None, logo: Path | None) -> "Item":
        """Local hero and logo files, when the store keeps them."""
        q = urllib.parse.quote(self.id, safe="")
        if hero:
            self.hero_path, self.hero = str(hero), f"/api/art?id={q}&kind=hero"
        if logo:
            self.logo_path, self.logo = str(logo), f"/api/art?id={q}&kind=logo"
        return self


# Steam tools that show up as "installed apps" but aren't games.
STEAM_TOOLS = re.compile(r"^(Proton|Steam Linux Runtime|Steamworks Common Redistributables|SteamVR|Steam Audio)", re.I)


# ---------- Steam ----------

def grid_art(root: Path, appid: str | int, suffix: str = "p") -> Path | None:
    """userdata/<user>/config/grid/<appid>p.png: art set in Steam, or by Steam ROM Manager for emulated games.
    The suffix picks the piece: "p" portrait capsule, "_hero" the wide hero, "_logo" the logo."""
    for ext in ("png", "jpg", "jpeg", "webp"):
        hits = glob.glob(str(root / f"userdata/*/config/grid/{appid}{suffix}.{ext}"))
        if hits:
            return Path(hits[0])
    return None


def _cached(root: Path, appid: str, name: str) -> Path | None:
    """Steam's own art cache. Older clients keep <appid>_<name>, newer ones <appid>/<name> or <appid>/<hash>/<name>."""
    cache = root / "appcache/librarycache"
    stem, ext = name.rsplit(".", 1)
    for pattern in (f"{appid}/{name}", f"{appid}/*/{name}", f"{appid}_{name}", f"{appid}_{stem}.{'png' if ext == 'jpg' else ext}"):
        hits = glob.glob(str(cache / pattern))
        if hits:
            return Path(hits[0])
    return None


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
    return steam_play_stats(root)[0]


def steam_play_stats(root: Path) -> tuple[dict[str, int], dict[str, int]]:
    """(appid -> LastPlayed, appid -> Playtime in minutes), from localconfig.vdf of each account on this machine."""
    best: dict[str, int] = {}
    minutes: dict[str, int] = {}
    for cfg in glob.glob(str(root / "userdata/*/config/localconfig.vdf")):
        try:
            data = vdf.loads(Path(cfg).read_text(errors="replace"))
        except OSError:
            continue
        apps = vdf.get_ci(data, "UserLocalConfigStore", "Software", "Valve", "Steam", "apps") or vdf.get_ci(data, "UserLocalConfigStore", "Software", "Valve", "Steam", "Apps") or {}
        for appid, info in apps.items():
            if not isinstance(info, dict):
                continue
            if str(info.get("LastPlayed", "0")).isdigit():
                best[appid] = max(best.get(appid, 0), int(info["LastPlayed"]))
            if str(info.get("Playtime", "0")).isdigit():
                minutes[appid] = max(minutes.get(appid, 0), int(info.get("Playtime", 0)))
    return best, minutes


def steam_art(root: Path, appid: str) -> Path | None:
    """The portrait cover: custom grid art first (what the user chose), then Steam's cache."""
    grid = grid_art(root, appid)
    if grid:
        return grid
    return _cached(root, appid, "library_600x900.jpg")


def steam_hero_logo(root: Path, appid: str) -> tuple[Path | None, Path | None]:
    """The wide hero and the transparent logo: the user's grid choices first, then Steam's cache."""
    hero = grid_art(root, appid, "_hero") or _cached(root, appid, "library_hero.jpg")
    logo = grid_art(root, appid, "_logo") or _cached(root, appid, "logo.png")
    return hero, logo


def steam_command(url: str) -> list:
    if shutil.which("steam"):
        return ["steam", url]
    if shutil.which("flatpak") and _flatpak_has("com.valvesoftware.Steam"):
        return ["flatpak", "run", "com.valvesoftware.Steam", url]
    return ["xdg-open", url]


def steam_games() -> list[Item]:
    items: list[Item] = []
    for root in steam_roots():
        played, minutes = steam_play_stats(root)
        for lib in steam_library_paths(root):
            for acf in glob.glob(str(lib / "steamapps/appmanifest_*.acf")):
                try:
                    st = vdf.get_ci(vdf.loads(Path(acf).read_text(errors="replace")), "AppState") or {}
                except OSError:
                    continue
                appid, name = str(st.get("appid", "")), st.get("name", "")
                if not appid or not name or STEAM_TOOLS.match(name):
                    continue
                cdn = f"https://cdn.cloudflare.steamstatic.com/steam/apps/{appid}"
                it = Item(f"steam:{appid}", "game", "steam", name, art=f"{cdn}/library_600x900.jpg", hero=f"{cdn}/library_hero.jpg", logo=f"{cdn}/logo.png",
                          last_played=played.get(appid, 0), playtime=minutes.get(appid, 0), launch=steam_command(f"steam://rungameid/{appid}"))
                items.append(it.with_art(steam_art(root, appid)).with_hero_logo(*steam_hero_logo(root, appid)))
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
            short = int(appid) & 0xFFFFFFFF
            it = Item(f"shortcut:{short}", "game", "shortcut", name, color="#3a3f4b", last_played=int(vdf.get_ci(sc, "LastPlayTime") or 0), launch=steam_command(f"steam://rungameid/{gid}"))
            out.append(it.with_art(grid_art(root, short)).with_hero_logo(grid_art(root, short, "_hero"), grid_art(root, short, "_logo")))
    return out


# ---------- Heroic (Epic, GOG, Amazon) ----------

def heroic_dirs() -> list[Path]:
    return [p for p in (HOME / ".config/heroic", HOME / ".var/app/com.heroicgameslauncher.hgl/config/heroic") if p.exists()]


def _heroic_library(path: Path, key: str) -> dict[str, dict]:
    """app_name -> entry from Heroic's store cache (titles and cover art URLs)."""
    try:
        return {str(g.get("app_name")): g for g in json.loads(path.read_text()).get(key, []) if isinstance(g, dict)}
    except (OSError, json.JSONDecodeError, AttributeError):
        return {}


def _remote_art(entry: dict) -> str:
    url = str(entry.get("art_square") or "")
    return url if url.startswith("https://") else ""


def heroic_games() -> list[Item]:
    items: list[Item] = []
    for d in heroic_dirs():
        epic = d / "legendaryConfig/legendary/installed.json"
        if epic.exists():
            lib = _heroic_library(d / "store_cache/legendary_library.json", "library")
            try:
                for app, info in json.loads(epic.read_text()).items():
                    entry = lib.get(app, {})
                    items.append(Item(f"heroic:legendary:{app}", "game", "heroic", info.get("title", app), art=_remote_art(entry), color="#2a2a2a", launch=["xdg-open", f"heroic://launch?appName={urllib.parse.quote(app)}&runner=legendary"], note="Epic Games"))
            except (OSError, json.JSONDecodeError, AttributeError):
                pass
        gog_installed = d / "gog_store/installed.json"
        if gog_installed.exists():
            lib = _heroic_library(d / "store_cache/gog_library.json", "games")
            try:
                for g in json.loads(gog_installed.read_text()).get("installed", []):
                    app = str(g.get("appName"))
                    entry = lib.get(app, {})
                    items.append(Item(f"heroic:gog:{app}", "game", "heroic", entry.get("title") or app, art=_remote_art(entry), color="#5c2d91", launch=["xdg-open", f"heroic://launch?appName={urllib.parse.quote(app)}&runner=gog"], note="GOG"))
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
            for gid, name, slug, last in con.execute("SELECT id, name, COALESCE(slug, ''), COALESCE(lastplayed, 0) FROM games WHERE installed = 1"):
                cmd = ["lutris", f"lutris:rungameid/{gid}"] if shutil.which("lutris") else ["flatpak", "run", "net.lutris.Lutris", f"lutris:rungameid/{gid}"]
                items.append(Item(f"lutris:{gid}", "game", "lutris", name, color="#7a4a12", last_played=int(last or 0), launch=cmd).with_art(lutris_art(db, slug)))
            con.close()
        except sqlite3.Error:
            pass
    return items


def lutris_art(db: Path, slug: str) -> Path | None:
    """Lutris keeps covers in its data folder (older) or cache folder (newer)."""
    if not slug or "/" in slug or slug.startswith("."):
        return None
    data = db.parent  # ~/.local/share/lutris or the Flatpak's data/lutris
    for d in (data / "coverart", data.parent.parent / "cache/lutris/coverart", HOME / ".cache/lutris/coverart"):
        for ext in ("jpg", "png"):
            f = d / f"{slug}.{ext}"
            if f.is_file():
                return f
    return None


# ---------- RetroArch playlists (emulated games) ----------

def retroarch_dirs() -> list[tuple[Path, list]]:
    """(config dir, argv prefix) for native and Flatpak RetroArch."""
    out = []
    native = HOME / ".config/retroarch"
    if native.is_dir():
        out.append((native, ["retroarch"]))
    flat = HOME / ".var/app/org.libretro.RetroArch/config/retroarch"
    if flat.is_dir():
        out.append((flat, ["flatpak", "run", "org.libretro.RetroArch"]))
    return out


def thumb_name(label: str) -> str:
    """RetroArch's thumbnail file name for a playlist label: these characters become underscores."""
    return re.sub(r'[&*/:`<>?\\|"]', "_", label)


def retroarch_games() -> list[Item]:
    items: list[Item] = []
    for cfg, prefix in retroarch_dirs():
        for lpl in sorted((cfg / "playlists").glob("*.lpl")):
            system = lpl.stem
            try:
                data = json.loads(lpl.read_text(errors="replace"))
            except (OSError, json.JSONDecodeError):
                continue
            if not isinstance(data, dict):
                continue
            default_core = str(data.get("default_core_path") or "")
            for e in (data.get("items") or [])[:5000]:
                if not isinstance(e, dict) or not e.get("path"):
                    continue
                rom = str(e["path"])
                label = str(e.get("label") or Path(rom.split("#")[0]).stem)
                core = str(e.get("core_path") or "")
                core = core if core and core != "DETECT" else default_core
                argv = [*prefix, "-L", core, rom] if core and core != "DETECT" else [*prefix, rom]
                key = hashlib.sha1(f"{lpl.name}|{rom}".encode()).hexdigest()[:12]
                thumbs = cfg / "thumbnails" / system
                box, snap = thumbs / "Named_Boxarts" / f"{thumb_name(label)}.png", thumbs / "Named_Snaps" / f"{thumb_name(label)}.png"
                it = Item(f"retroarch:{key}", "game", "retroarch", label, color="#25304a", launch=argv, note=system)
                # A screenshot of the game makes a fine backdrop; RetroArch has no logos.
                items.append(it.with_art(box if box.is_file() else None).with_hero_logo(snap if snap.is_file() else None, None))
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
    "rocks.shy.VacuumTube": "watch",  # YouTube's TV interface as an app
    "org.jellyfin.JellyfinDesktop": "watch",
    "com.stremio.Stremio": "watch",
    "net.retrodeck.retrodeck": "game",
    "org.DolphinEmu.dolphin-emu": "game",
    "io.github.streetpea.Chiaki4deck": "game",
    "dev.lizardbyte.app.Sunshine": "",  # a streaming server, nothing to open on the TV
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
        it = Item(f"flatpak:{app}", kind, "flatpak", name, color="#2e3440", launch=["flatpak", "run", app])
        icon = flatpak_icon(app)
        if icon:
            it.with_art(icon).art_style = "icon"
        out.append(it)
    return out


def flatpak_icon(app: str) -> Path | None:
    """The app's own icon from Flatpak's exports (user installs first, then system)."""
    for base in (HOME / ".local/share/flatpak/exports/share/icons/hicolor", Path("/var/lib/flatpak/exports/share/icons/hicolor")):
        for size, ext in (("256x256", "png"), ("512x512", "png"), ("scalable", "svg"), ("128x128", "png")):
            f = base / size / "apps" / f"{app}.{ext}"
            if f.is_file():
                return f
    return None


# ---------- Streaming services (in a browser, full screen) ----------

TV_UA = "Mozilla/5.0 (SMART-TV; Linux; Tizen 6.0) AppleWebKit/538.1 (KHTML, like Gecko) Version/6.0 TV Safari/538.1"

SERVICES = {
    "netflix": ("Netflix", "watch", "https://www.netflix.com/browse", "#b20710"),
    "youtube": ("YouTube", "watch", "https://www.youtube.com/tv", "#cc0000"),
    "prime": ("Prime Video", "watch", "https://www.primevideo.com", "#0f79af"),
    "disney": ("Disney+", "watch", "https://www.disneyplus.com", "#113ccf"),
    "max": ("HBO Max", "watch", "https://www.hbomax.com", "#002be7"),  # renamed from Max in 2025; play.max.com redirects
    "appletv": ("Apple TV", "watch", "https://tv.apple.com", "#1d1d1f"),  # Apple TV+ was renamed Apple TV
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
    "apple tv+": "appletv", "apple tv": "appletv", "paramount plus": "paramount", "paramount+": "paramount", "hulu": "hulu", "crunchyroll": "crunchyroll", "plex": "plex", "twitch": "twitch",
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


VACUUMTUBE = "rocks.shy.VacuumTube"  # MIT, on Flathub: YouTube's TV interface as an app, with controller support


def service_items(enabled: list[str], browser: str) -> list[Item]:
    out = []
    for sid in enabled:
        if sid not in SERVICES:
            continue
        name, kind, url, color = SERVICES[sid]
        if sid == "spotify" and _flatpak_has("com.spotify.Client"):
            continue  # the native app is listed from flatpak instead
        if sid == "youtube" and _flatpak_has(VACUUMTUBE):
            # A dedicated app beats a browser told to look like a TV: it's made for this and handles controllers itself.
            out.append(Item(f"service:{sid}", kind, "service", name, color=color, launch=["flatpak", "run", VACUUMTUBE]))
            continue
        # Otherwise YouTube's own TV interface, which only opens for browsers that say they're a TV.
        out.append(Item(f"service:{sid}", kind, "service", name, color=color, launch=browser_launch(url, browser, tv_ua=sid == "youtube")))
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
    items = steam_games() + heroic_games() + lutris_games() + retroarch_games()
    services = service_items(cfg.get("services", []), cfg.get("browser", "auto"))
    items += services
    flatpaks = flatpak_items()
    if any(s.id == "service:youtube" and s.launch[:2] == ["flatpak", "run"] for s in services):
        flatpaks = [f for f in flatpaks if f.id != f"flatpak:{VACUUMTUBE}"]  # the YouTube tile already opens it
    items += flatpaks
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
