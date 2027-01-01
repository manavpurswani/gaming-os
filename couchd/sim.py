"""A simulated living-room box, for developing and testing Couch without one.

    python3 -m couchd sim [--port 4450] [--dir DIR] [--fresh]

Builds a fake home folder with Steam, Heroic, Lutris, RetroArch and Flatpak
libraries (invented games, invented cover art) and a play history, plus fake
`steam`, `flatpak`, `systemctl`, `cec-ctl` and friends that only write what
they were asked to do into a log. Then it runs the real couchd against it on
127.0.0.1, so the real scanners, launcher, power and HDMI-CEC code all run.
Phone input goes to logging devices, since there is no /dev/uinput.

Nothing here touches the real home folder or the real system.
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import sqlite3
import sys
import tempfile
import time
from pathlib import Path

from . import vdf

ASSETS = Path(__file__).resolve().parent / "sim_assets"  # art made by ui/scripts/make_art.mjs
STEAM_USER = "10000001"

# appid, title, art folder, hours since last played (None = never), minutes played
STEAM_GAMES = [
    ("3900010", "Lantern Drift", "lantern-drift", 2, 2870),
    ("3900020", "Orbit Garden", "orbit-garden", 26, 615),
    ("3900030", "Tidebreaker", "tidebreaker", None, 0),
    ("3900040", "Kettle & Crown", "kettle-and-crown", 200, 1340),
    ("3900050", "Night Shift Diner", "night-shift-diner", None, 0),
    ("3900060", "Pocket Rally", "pocket-rally", 50, 95),
    ("3900070", "Hollow Pines", "hollow-pines", None, 0),
    ("3900080", "Starfold Tactics", "starfold-tactics", 700, 7410),
    ("3900090", "Mossy Kingdom", "mossy-kingdom", 5, 480),
    ("3900100", "Bubble Bakers", "bubble-bakers", 30, 212),
    ("3900110", "Iron Meadow", "iron-meadow", None, 0),
    ("3900120", "Skyline Sprint", "skyline-sprint", 1500, 33),
]
STEAM_TOOLS = [("1493710", "Proton Experimental"), ("1628350", "Steam Linux Runtime 3.0 (sniper)")]

FLATPAKS = [
    ("com.spotify.Client", "Spotify"),
    ("tv.kodi.Kodi", "Kodi"),
    ("com.moonlight_stream.Moonlight", "Moonlight"),
    ("com.discordapp.Discord", "Discord"),
    ("org.chromium.Chromium", "Chromium"),
    ("org.libretro.RetroArch", "RetroArch"),
]

FAKE_TOOLS = ["steam", "flatpak", "xdg-open", "lutris", "retroarch", "systemctl", "loginctl", "cec-ctl"]

FAKE_SCRIPT = """#!/bin/sh
# Simulated system tool for Couch's simulated box: it only records what it was asked.
name=$(basename "$0")
printf '%s %s\\n' "$name" "$*" >> "$COUCH_SIM_LOG"
case "$name $1" in
  "flatpak list") cat "$COUCH_SIM_DIR/flatpaks.tsv" ;;
  "flatpak info") grep -q "^$2	" "$COUCH_SIM_DIR/flatpaks.tsv" || exit 1 ;;
  "cec-ctl -d") [ $# -eq 2 ] && printf 'Driver Info:\\n\\tDriver Name  : sim\\nPhysical Address : 1.0.0.0\\n' ;;
esac
exit 0
"""


def _write(path: Path, data: str | bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if isinstance(data, bytes):
        path.write_bytes(data)
    else:
        path.write_text(data)


def _cover(name: str, dest: Path, piece: str = "capsule.jpg") -> None:
    """Copies one piece of a game's art (capsule.jpg, hero.jpg or logo.png) to where a launcher keeps it."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(ASSETS / "art" / name / piece, dest)


def build(world: Path, now: int | None = None) -> Path:
    """Creates the simulated box under `world` and returns its fake home folder."""
    now = now or int(time.time())
    home = world / "home"
    steam = home / ".local/share/Steam"

    # Steam: two library folders (internal drive and an SD card), manifests, art, play history.
    sd = home / "sdcard"
    _write(steam / "steamapps/libraryfolders.vdf", f'"libraryfolders"\n{{\n "0" {{ "path" "{steam}" }}\n "1" {{ "path" "{sd}" }}\n}}\n')
    played, minutes = {}, {}
    for i, (appid, title, cover, hours, mins) in enumerate(STEAM_GAMES):
        lib = sd if i % 4 == 3 else steam
        _write(lib / f"steamapps/appmanifest_{appid}.acf", f'"AppState"\n{{\n "appid" "{appid}"\n "name" "{title}"\n "StateFlags" "4"\n}}\n')
        cache = steam / f"appcache/librarycache/{appid}"
        _cover(cover, cache / "library_600x900.jpg")
        _cover(cover, cache / "library_hero.jpg", "hero.jpg")
        _cover(cover, cache / "logo.png", "logo.png")
        if hours is not None:
            played[appid] = now - hours * 3600
            minutes[appid] = mins
    for appid, title in STEAM_TOOLS:
        _write(steam / f"steamapps/appmanifest_{appid}.acf", f'"AppState" {{ "appid" "{appid}" "name" "{title}" }}\n')
    apps = "\n".join(f'     "{a}" {{ "LastPlayed" "{t}" "Playtime" "{minutes[a]}" }}' for a, t in played.items())
    cfg = steam / f"userdata/{STEAM_USER}/config"
    _write(cfg / "localconfig.vdf", f'"UserLocalConfigStore"\n{{\n "Software" {{ "Valve" {{ "Steam" {{ "apps"\n {{\n{apps}\n }} }} }} }}\n}}\n')

    # Non-Steam shortcuts: an emulator frontend, a game added by Steam ROM Manager (with grid art), and Couch itself.
    comet = vdf.shortcut_appid('"/home/you/Emulation/roms/comet-quest.sfc"', "Comet Quest")
    shortcuts = {
        "0": {"appid": vdf.shortcut_appid('"/usr/bin/es-de"', "ES-DE"), "AppName": "ES-DE", "Exe": '"/usr/bin/es-de"', "LastPlayTime": now - 9 * 86400},
        "1": {"appid": comet, "AppName": "Comet Quest", "Exe": '"/home/you/Emulation/roms/comet-quest.sfc"', "LastPlayTime": now - 3 * 86400},
        "2": {"appid": vdf.shortcut_appid('"/couch/bin/couch-ui"', "Couch"), "AppName": "Couch", "Exe": '"/couch/bin/couch-ui"'},
    }
    _write(cfg / "shortcuts.vdf", vdf.binary_dumps({"shortcuts": shortcuts}))
    _cover("comet-quest", cfg / f"grid/{comet & 0xFFFFFFFF}p.jpg")
    _cover("comet-quest", cfg / f"grid/{comet & 0xFFFFFFFF}_hero.jpg", "hero.jpg")
    _cover("comet-quest", cfg / f"grid/{comet & 0xFFFFFFFF}_logo.png", "logo.png")

    # Heroic (Epic and GOG). Cover art there is remote, so offline it falls back to a coloured tile.
    heroic = home / ".config/heroic"
    _write(heroic / "legendaryConfig/legendary/installed.json", json.dumps({"VaultRunners": {"title": "Vault Runners", "app_name": "VaultRunners"}}))
    _write(heroic / "store_cache/legendary_library.json", json.dumps({"library": [{"app_name": "VaultRunners", "title": "Vault Runners", "art_square": ""}]}))
    _write(heroic / "gog_store/installed.json", json.dumps({"installed": [{"appName": "1200000001"}]}))
    _write(heroic / "store_cache/gog_library.json", json.dumps({"games": [{"app_name": "1200000001", "title": "Paper Lanterns", "art_square": ""}]}))

    # Lutris: one installed game with a cover, one uninstalled.
    db = home / ".local/share/lutris/pga.db"
    db.parent.mkdir(parents=True, exist_ok=True)
    if db.exists():
        db.unlink()
    con = sqlite3.connect(db)
    con.execute("CREATE TABLE games (id INTEGER PRIMARY KEY, name TEXT, slug TEXT, runner TEXT, installed INTEGER, lastplayed INTEGER)")
    con.executemany("INSERT INTO games VALUES (?,?,?,?,?,?)", [(1, "Brick Bandits", "brick-bandits", "wine", 1, now - 4 * 86400), (2, "Uninstalled Thing", "uninstalled-thing", "wine", 0, 0)])
    con.commit()
    con.close()
    _cover("brick-bandits", home / ".cache/lutris/coverart/brick-bandits.jpg")

    # RetroArch (Flatpak): a playlist of homebrew with box art thumbnails.
    ra = home / ".var/app/org.libretro.RetroArch/config/retroarch"
    core = "/home/you/.var/app/org.libretro.RetroArch/config/retroarch/cores/sim_libretro.so"
    _write(ra / "playlists/Handheld Homebrew.lpl", json.dumps({
        "version": "1.5", "default_core_path": core, "default_core_name": "Sim",
        "items": [
            {"path": "/home/you/roms/pixel-knight.gb", "label": "Pixel Knight", "core_path": "DETECT", "core_name": "DETECT", "crc32": "00000000|crc", "db_name": "Handheld Homebrew.lpl"},
            {"path": "/home/you/roms/space-mole.gb", "label": "Space Mole: Deep Dig", "core_path": core, "core_name": "Sim", "crc32": "00000000|crc", "db_name": "Handheld Homebrew.lpl"},
        ],
    }, indent=1))
    for name, label in (("pixel-knight", "Pixel Knight"), ("space-mole", "Space Mole_ Deep Dig")):
        _cover(name, ra / f"thumbnails/Handheld Homebrew/Named_Boxarts/{label}.png")
        _cover(name, ra / f"thumbnails/Handheld Homebrew/Named_Snaps/{label}.png", "hero.jpg")

    # Flatpak app icons: plain made-up marks, not the apps' real logos.
    icons = home / ".local/share/flatpak/exports/share/icons/hicolor/scalable/apps"
    for i, (app, name) in enumerate(FLATPAKS):
        hue = (i * 57 + 190) % 360
        _write(icons / f"{app}.svg", f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="hsl({hue} 45% 42%)"/><text x="32" y="43" font-family="sans-serif" font-size="30" font-weight="700" text-anchor="middle" fill="#fff">{name[0]}</text></svg>')

    # Fake system tools and devices.
    _write(world / "flatpaks.tsv", "".join(f"{a}\t{n}\n" for a, n in FLATPAKS))
    bindir = world / "bin"
    bindir.mkdir(parents=True, exist_ok=True)
    for tool in FAKE_TOOLS:
        f = bindir / tool
        f.write_text(FAKE_SCRIPT)
        f.chmod(0o755)
    _write(world / "dev/cec0", "")
    _write(world / "calls.log", "")
    (world / "run").mkdir(exist_ok=True)
    (world / "run").chmod(0o700)
    return home


def env_for(world: Path) -> dict:
    env = dict(os.environ)
    env.update({
        "HOME": str(world / "home"),
        "PATH": f"{world / 'bin'}:/usr/bin:/bin",
        "XDG_RUNTIME_DIR": str(world / "run"),
        "COUCH_CONFIG_DIR": str(world / "home/.config/couch"),
        "COUCH_CEC_DEVICE": str(world / "dev/cec0"),
        "COUCH_SIM": "1",
        "COUCH_SIM_DIR": str(world),
        "COUCH_SIM_LOG": str(world / "calls.log"),
    })
    env.pop("COUCH_DEMO", None)
    return env


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="couch sim", description="Run Couch against a simulated box on this computer.")
    ap.add_argument("--port", type=int, default=7788)
    ap.add_argument("--dir", type=Path, help="where to build the simulated box (default: a new temporary folder)")
    ap.add_argument("--fresh", action="store_true", help="forget settings and profiles from an earlier run in --dir")
    args = ap.parse_args(argv)
    world = (args.dir or Path(tempfile.mkdtemp(prefix="couch-sim-"))).resolve()
    if args.fresh and (world / "home/.config/couch").exists():
        shutil.rmtree(world / "home/.config/couch")
    build(world)
    print(f"Simulated box in {world}\nCouch on http://127.0.0.1:{args.port}/  (phone remote: /remote)", flush=True)
    os.chdir(Path(__file__).resolve().parent.parent)
    # A fresh interpreter, so every module sees the simulated home folder and tools.
    os.execve(sys.executable, [sys.executable, "-m", "couchd", "serve", "--host", "127.0.0.1", "--port", str(args.port)], env_for(world))
    return 0
