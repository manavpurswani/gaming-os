"""couch: the command line.

  python3 -m couchd serve            run the home-screen server (systemd runs this)
  python3 -m couchd doctor           check what works on this machine
  python3 -m couchd cec on|standby   control the TV over HDMI-CEC
  python3 -m couchd add-to-steam     add Couch to Steam as a non-Steam game (Gaming Mode)
  python3 -m couchd remove-from-steam  take it out again (uninstall.sh runs this)
  python3 -m couchd update           pull the latest version and restart
  python3 -m couchd pin              show the phone pairing PIN
  python3 -m couchd sim              run against a simulated box (development, no games PC needed)
"""
from __future__ import annotations

import argparse
import logging
import shutil
import sys
from pathlib import Path

from . import config, devices, library, vdf


def steam_running() -> bool:
    """Steam rewrites shortcuts.vdf when it quits, so edits made while it runs are lost."""
    for comm in Path("/proc").glob("[0-9]*/comm"):
        try:
            if comm.read_text().strip() == "steam":
                return True
        except OSError:
            continue
    return False


def is_couch(shortcut: dict) -> bool:
    return vdf.get_ci(shortcut, "AppName") == "Couch" and "couch-ui" in str(vdf.get_ci(shortcut, "Exe") or "")


def add_to_steam() -> int:
    roots = library.steam_roots()
    if not roots:
        print("Steam isn't installed for this user.")
        return 1
    if steam_running():
        print("Close Steam first (it would undo the change when it quits), then run: couch add-to-steam")
        return 1
    launcher = config.INSTALL_DIR / "bin" / "couch-ui"
    exe = f'"{launcher}"'
    added = 0
    for f in library.shortcut_files(roots[0]) or []:
        data = vdf.binary_loads(f.read_bytes()) if f.stat().st_size else {"shortcuts": {}}
        shortcuts = vdf.get_ci(data, "shortcuts") or {}
        if any(is_couch(s) for s in shortcuts.values()):
            print(f"Already in {f}")
            continue
        shutil.copy2(f, f.with_suffix(".vdf.bak"))
        nxt = max((int(k) for k in shortcuts if str(k).isdigit()), default=-1) + 1
        shortcuts[str(nxt)] = {
            "appid": vdf.shortcut_appid(exe, "Couch"),
            "AppName": "Couch",
            "Exe": exe,
            "StartDir": f'"{config.INSTALL_DIR}"',
            "icon": str(config.INSTALL_DIR / "assets" / "icon.png"),
            "ShortcutPath": "",
            "LaunchOptions": "",
            "IsHidden": 0,
            "AllowDesktopConfig": 1,
            "AllowOverlay": 1,
            "OpenVR": 0,
            "Devkit": 0,
            "DevkitGameID": "",
            "DevkitOverrideAppID": 0,
            "LastPlayTime": 0,
            "FlatpakAppID": "",
            "tags": {"0": "Couch"},
        }
        data["shortcuts"] = shortcuts
        f.write_bytes(vdf.binary_dumps(data))
        print(f"Added Couch to {f} (backup: {f.with_suffix('.vdf.bak').name})")
        added += 1
    if not library.shortcut_files(roots[0]):
        print("No Steam user found yet. Open Steam and sign in once, then run this again.")
        return 1
    if added:
        print("Restart Steam to see it in your library.")
    return 0


def remove_from_steam() -> int:
    roots = library.steam_roots()
    if not roots:
        return 0
    if steam_running():
        print("Close Steam first, then run: couch remove-from-steam")
        return 1
    for f in library.shortcut_files(roots[0]) or []:
        if not f.stat().st_size:
            continue
        data = vdf.binary_loads(f.read_bytes())
        shortcuts = vdf.get_ci(data, "shortcuts") or {}
        keep = [s for s in shortcuts.values() if not is_couch(s)]
        if len(keep) == len(shortcuts):
            continue
        shutil.copy2(f, f.with_suffix(".vdf.bak"))
        data["shortcuts"] = {str(i): s for i, s in enumerate(keep)}
        f.write_bytes(vdf.binary_dumps(data))
        print(f"Removed Couch from {f} (backup: {f.with_suffix('.vdf.bak').name})")
    return 0


def doctor() -> int:
    cfg = config.load()
    ok = lambda b: "ok " if b else "-- "  # noqa: E731
    steam = library.steam_roots()
    print(f"Couch {config.VERSION}  config: {config.path()}")
    print(f"{ok(bool(steam))} Steam: {', '.join(map(str, steam)) or 'not found'}")
    print(f"{ok(bool(library.heroic_dirs()))} Heroic (Epic/GOG): {'found' if library.heroic_dirs() else 'not installed'}")
    print(f"{ok(Path.home().joinpath('.local/share/lutris/pga.db').exists())} Lutris")
    print(f"{ok(bool(shutil.which('flatpak')))} Flatpak: {len(library.flatpak_apps())} apps")
    b = library.browser_command(cfg.get("browser", "auto"))
    print(f"{ok(bool(b))} Browser for streaming: {' '.join(b) if b else 'none found (install Chrome or Chromium from Discover/Flathub)'}")
    inp = devices.Input()
    print(f"{ok(inp.available)} Phone controller (uinput): {'ready' if inp.available else 'no access to /dev/uinput; run install.sh'}")
    inp.close()
    print(f"{ok(bool(devices.cec_backend()))} HDMI-CEC: {devices.cec_backend() or 'no CEC device (needs a CEC-capable port or USB-CEC adapter)'}")
    print(f"{ok(bool(cfg.get('tmdb_key')))} Where-to-watch search: {'TMDB key set' if cfg.get('tmdb_key') else 'add a free TMDB key in Settings'}")
    print(f"    Phone remote: http://{__import__('couchd.server', fromlist=['lan_ip']).lan_ip()}:{cfg['port']}/remote  PIN {cfg['pin']}")
    return 0


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog="couch", description="Couch: a console-style home screen for a living-room PC.")
    sub = ap.add_subparsers(dest="cmd")
    s = sub.add_parser("serve")
    s.add_argument("--port", type=int)
    s.add_argument("--host", default="0.0.0.0")
    s.add_argument("-v", "--verbose", action="store_true")
    sub.add_parser("doctor")
    c = sub.add_parser("cec")
    c.add_argument("action", choices=["on", "standby"])
    sub.add_parser("add-to-steam")
    sub.add_parser("remove-from-steam")
    sub.add_parser("update")
    sub.add_parser("pin")
    sub.add_parser("sim", help="run against a simulated box")
    if (argv if argv is not None else sys.argv[1:])[:1] == ["sim"]:
        from . import sim

        return sim.main((argv if argv is not None else sys.argv[1:])[1:])
    args = ap.parse_args(argv)
    logging.basicConfig(level=logging.DEBUG if getattr(args, "verbose", False) else logging.INFO, format="%(asctime)s %(name)s %(levelname)s %(message)s")
    if args.cmd in (None, "serve"):
        from . import server

        server.serve(getattr(args, "port", None), getattr(args, "host", "0.0.0.0"))
        return 0
    if args.cmd == "doctor":
        return doctor()
    if args.cmd == "cec":
        r = devices.cec(args.action)
        print(r.get("message") or f"ok ({r.get('backend')})")
        return 0 if r["ok"] else 1
    if args.cmd == "add-to-steam":
        return add_to_steam()
    if args.cmd == "remove-from-steam":
        return remove_from_steam()
    if args.cmd == "update":
        st = config.update_status()
        if not st.get("available"):
            print(st.get("reason") or f"Up to date ({st.get('current')}).")
            return 0
        r = config.apply_update()
        print(r["message"])
        return 0 if r["ok"] else 1
    if args.cmd == "pin":
        print(config.load()["pin"])
        return 0
    return 1


if __name__ == "__main__":
    sys.exit(main())
