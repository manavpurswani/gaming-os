"""
The launcher agent: starts apps from inside Couch's own Steam process tree.

In Steam's Gaming Mode, gamescope only shows windows that belong to a Steam
app: it finds the app id from the window's process cgroup or by walking up to
Steam's `reaper`. couchd runs as a systemd user service, so anything it starts
directly has no app id and never appears on the TV. `bin/couch-ui` (which
Steam launches as the "Couch" shortcut) starts this agent next to the browser.
couchd hands it launch requests over a Unix socket that only this user can
open, and whatever the agent starts inherits Couch's app id and shows up.

In Desktop Mode, or when the agent isn't running, couchd starts apps itself.
"""
from __future__ import annotations

import ctypes
import json
import os
import signal
import socket
import subprocess
import sys
from pathlib import Path

PR_SET_PDEATHSIG = 1


def socket_path() -> Path:
    runtime = os.environ.get("XDG_RUNTIME_DIR") or f"/run/user/{os.getuid()}"
    return Path(runtime) / "couch-launch.sock"


def valid_argv(value: object) -> list[str] | None:
    if isinstance(value, list) and value and len(value) <= 64 and all(isinstance(a, str) and len(a) < 4096 for a in value):
        return value
    return None


def send(argv: list[str], timeout: float = 2.0) -> bool:
    """Asks a running agent to start argv. False if there is no agent to ask."""
    path = socket_path()
    if not path.exists():
        return False
    try:
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as s:
            s.settimeout(timeout)
            s.connect(str(path))
            s.sendall(json.dumps({"argv": argv}).encode() + b"\n")
            return s.recv(16).startswith(b"ok")
    except OSError:
        return False


def _die_with_parent() -> None:
    """Exit when the browser (our parent) exits, so Steam sees Couch close."""
    try:
        ctypes.CDLL(None, use_errno=True).prctl(PR_SET_PDEATHSIG, signal.SIGTERM)
    except (OSError, AttributeError):
        pass


def serve() -> int:
    _die_with_parent()
    parent = os.getppid()
    path = socket_path()
    try:
        path.unlink()
    except FileNotFoundError:
        pass
    old = os.umask(0o177)  # the socket is this user's only
    srv = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    srv.bind(str(path))
    os.umask(old)
    srv.listen(4)
    srv.settimeout(2.0)
    signal.signal(signal.SIGCHLD, signal.SIG_IGN)  # don't leave zombies
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))  # run the cleanup below
    try:
        while os.getppid() == parent:
            try:
                conn, _ = srv.accept()
            except socket.timeout:
                continue
            with conn:
                conn.settimeout(2.0)
                try:
                    argv = valid_argv(json.loads(conn.makefile().readline() or "null").get("argv"))
                except (OSError, ValueError, AttributeError):
                    argv = None
                if not argv:
                    conn.sendall(b"bad\n")
                    continue
                try:
                    subprocess.Popen(argv, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                    conn.sendall(b"ok\n")
                except OSError:
                    conn.sendall(b"fail\n")
    finally:
        srv.close()
        try:
            path.unlink()
        except FileNotFoundError:
            pass
    return 0


if __name__ == "__main__":
    sys.exit(serve())
