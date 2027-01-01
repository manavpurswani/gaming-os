"""Settings, profiles and self-update. Stored in ~/.config/couch/config.json."""
from __future__ import annotations

import json
import os
import secrets
import subprocess
import threading
from pathlib import Path

VERSION = "0.1.0"
REPO = "manavpurswani/gaming-os"

CONFIG_DIR = Path(os.environ.get("COUCH_CONFIG_DIR", Path.home() / ".config" / "couch"))
INSTALL_DIR = Path(__file__).resolve().parent.parent

PROFILE_COLORS = ["#5b8def", "#e5734b", "#3fb27f", "#c062d8", "#e2b93b", "#e05c7a"]

DEFAULTS = {
    "port": 7788,
    "region": "US",
    "tmdb_key": "",
    "browser": "auto",
    "cec": True,
    "pin": "",
    "services": ["netflix", "youtube", "prime", "disney", "max", "spotify", "twitch", "plex"],
    "language": "auto",  # auto | en | es
    "text_size": 1,  # 1, 1.2 or 1.4
    "button_labels": "auto",  # auto | xbox | playstation | nintendo | keyboard
    "idle_minutes": 10,  # dim the TV after this long without input; 0 = never
    "hidden": [],  # item ids hidden from every row
    "sounds": True,  # short navigation sounds on the TV, quiet by default
    "parent_pin": "",  # 4 digits; needed to leave a kid profile or change what it shows
    "profiles": [{"id": "p1", "name": "Player 1", "color": PROFILE_COLORS[0], "favorites": []}],
}

_lock = threading.Lock()


def path() -> Path:
    return CONFIG_DIR / "config.json"


def load() -> dict:
    try:
        data = json.loads(path().read_text())
        os.chmod(path(), 0o600)  # files from older versions were readable by other users
    except (FileNotFoundError, json.JSONDecodeError):
        data = {}
    except OSError:
        pass
    cfg = {**DEFAULTS, **data}
    if not cfg.get("pin") or len(str(cfg["pin"])) < 6:
        cfg["pin"] = f"{secrets.randbelow(1000000):06d}"
        save(cfg)
    return cfg


def save(cfg: dict) -> None:
    # The file holds the pairing PIN, the parent PIN and the TMDB key: only this user may read it.
    with _lock:
        CONFIG_DIR.mkdir(mode=0o700, parents=True, exist_ok=True)
        tmp = path().with_suffix(".tmp")
        fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w") as f:
            f.write(json.dumps(cfg, indent=2))
        os.chmod(tmp, 0o600)
        os.replace(tmp, path())


def public(cfg: dict) -> dict:
    """Settings safe to send to the UI: the TMDB key is reduced to set/unset."""
    out = {k: v for k, v in cfg.items() if k not in ("tmdb_key", "pin", "tokens", "parent_pin")}
    out["tmdb_key_set"] = bool(cfg.get("tmdb_key"))
    out["parent_pin_set"] = bool(cfg.get("parent_pin"))
    return out


# ---------- Updates ----------

def _git(*args: str, timeout: int = 30) -> tuple[int, str]:
    try:
        p = subprocess.run(["git", "-C", str(INSTALL_DIR), *args], capture_output=True, text=True, timeout=timeout)
        return p.returncode, (p.stdout + p.stderr).strip()
    except (OSError, subprocess.TimeoutExpired) as e:
        return 1, str(e)


def update_status() -> dict:
    """Is there a newer commit on main? Uses git, so it works for installs made by install.sh."""
    if not (INSTALL_DIR / ".git").exists():
        return {"available": False, "reason": "Installed without git. To update, run the install command again."}
    code, out = _git("fetch", "--quiet", "origin", "main")
    if code != 0:
        return {"available": False, "reason": f"Couldn't reach GitHub: {out[:200]}"}
    _, local = _git("rev-parse", "HEAD")
    _, remote = _git("rev-parse", "origin/main")
    _, log = _git("log", "--oneline", "HEAD..origin/main")
    return {"available": local != remote and bool(log), "current": local[:7], "latest": remote[:7], "changes": log.splitlines()[:10]}


def apply_update() -> dict:
    code, out = _git("pull", "--ff-only", "origin", "main", timeout=120)
    if code != 0:
        return {"ok": False, "message": out[-400:]}
    # Restart ourselves through systemd so the new code runs.
    subprocess.Popen(["systemctl", "--user", "restart", "couchd.service"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return {"ok": True, "message": out[-400:]}
