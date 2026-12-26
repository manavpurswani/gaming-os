"""Virtual input devices (for the phone controller), HDMI-CEC and power.

Input uses the Linux uinput interface directly through ioctl, so it needs no
Python packages. The phone becomes an Xbox 360-style pad (which Steam Input
recognises), a keyboard and a mouse. Without /dev/uinput access (macOS,
missing udev rule) a FakeDevice logs events instead, and /api/state says so.
"""
from __future__ import annotations

import fcntl
import logging
import os
import shutil
import struct
import subprocess
import threading
import time
import unicodedata

log = logging.getLogger("couchd.devices")

EV_SYN, EV_KEY, EV_REL, EV_ABS = 0x00, 0x01, 0x02, 0x03
SYN_REPORT = 0
BUS_USB = 0x03

UI_SET_EVBIT = 0x40045564
UI_SET_KEYBIT = 0x40045565
UI_SET_RELBIT = 0x40045566
UI_SET_ABSBIT = 0x40045567
UI_DEV_SETUP = 0x405C5503
UI_ABS_SETUP = 0x401C5504
UI_DEV_CREATE = 0x5501
UI_DEV_DESTROY = 0x5502

# Gamepad (Linux xpad layout)
PAD_BUTTONS = {
    "a": 0x130, "b": 0x131, "x": 0x133, "y": 0x134,
    "lb": 0x136, "rb": 0x137, "back": 0x13A, "start": 0x13B, "guide": 0x13C, "ls": 0x13D, "rs": 0x13E,
}
ABS_X, ABS_Y, ABS_Z, ABS_RX, ABS_RY, ABS_RZ, ABS_HAT0X, ABS_HAT0Y = 0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x10, 0x11
PAD_AXES = {"lx": ABS_X, "ly": ABS_Y, "rx": ABS_RX, "ry": ABS_RY, "lt": ABS_Z, "rt": ABS_RZ}
DPAD = {"up": (ABS_HAT0Y, -1), "down": (ABS_HAT0Y, 1), "left": (ABS_HAT0X, -1), "right": (ABS_HAT0X, 1)}

# Keyboard
KEYS = {
    "esc": 1, "backspace": 14, "tab": 15, "enter": 28, "space": 57, "leftshift": 42, "leftctrl": 29, "leftalt": 56, "leftmeta": 125,
    "up": 103, "left": 105, "right": 106, "down": 108, "home": 102, "end": 107, "pageup": 104, "pagedown": 109, "delete": 111,
    "volumeup": 115, "volumedown": 114, "mute": 113, "playpause": 164, "nextsong": 163, "previoussong": 165, "f11": 87,
}
_ROWS = {"1234567890": 2, "qwertyuiop": 16, "asdfghjkl": 30, "zxcvbnm": 44}
for row, start in _ROWS.items():
    for i, ch in enumerate(row):
        KEYS[ch] = start + i
CHAR_KEYS: dict[str, tuple[int, bool]] = {c: (KEYS[c], False) for c in "1234567890qwertyuiopasdfghjklzxcvbnm"}
CHAR_KEYS.update({c.upper(): (KEYS[c], True) for c in "qwertyuiopasdfghjklzxcvbnm"})
CHAR_KEYS.update({" ": (57, False), "\n": (28, False), "\t": (15, False)})
for plain, shifted, code in [("-", "_", 12), ("=", "+", 13), ("[", "{", 26), ("]", "}", 27), (";", ":", 39), ("'", '"', 40), ("`", "~", 41), ("\\", "|", 43), (",", "<", 51), (".", ">", 52), ("/", "?", 53)]:
    CHAR_KEYS[plain] = (code, False)
    CHAR_KEYS[shifted] = (code, True)
for d, s in zip("1234567890", "!@#$%^&*()"):
    CHAR_KEYS[s] = (KEYS[d], True)

# Mouse
REL_X, REL_Y, REL_WHEEL = 0x00, 0x01, 0x08
MOUSE_BUTTONS = {"left": 0x110, "right": 0x111, "middle": 0x112}


def event_bytes(etype: int, code: int, value: int) -> bytes:
    """struct input_event on 64-bit Linux: timeval (2 longs), u16 type, u16 code, s32 value."""
    t = time.time()
    return struct.pack("qqHHi", int(t), int((t % 1) * 1_000_000), etype, code, value)


def setup_bytes(name: str, vendor: int, product: int) -> bytes:
    """struct uinput_setup: input_id (4 x u16), char name[80], u32 ff_effects_max."""
    return struct.pack("HHHH80sI", BUS_USB, vendor, product, 1, name.encode()[:79], 0)


def abs_setup_bytes(code: int, lo: int, hi: int, flat: int = 0, fuzz: int = 0) -> bytes:
    """struct uinput_abs_setup: u16 code, padding, struct input_absinfo (6 x s32).

    Fuzz must be 0 on the d-pad and triggers: the kernel drops changes smaller
    than fuzz/2, which would swallow every -1..1 d-pad press (xpad does the same).
    """
    return struct.pack("HHiiiiii", code, 0, 0, lo, hi, fuzz, flat, 0)


class UInputDevice:
    def __init__(self, name: str, vendor: int, product: int, keys=(), rels=(), absinfo: dict[int, tuple[int, int, int]] | None = None):
        self.fd = os.open("/dev/uinput", os.O_WRONLY | os.O_NONBLOCK)
        self.lock = threading.Lock()
        if keys:
            fcntl.ioctl(self.fd, UI_SET_EVBIT, EV_KEY)
            for k in keys:
                fcntl.ioctl(self.fd, UI_SET_KEYBIT, k)
        if rels:
            fcntl.ioctl(self.fd, UI_SET_EVBIT, EV_REL)
            for r in rels:
                fcntl.ioctl(self.fd, UI_SET_RELBIT, r)
        if absinfo:
            fcntl.ioctl(self.fd, UI_SET_EVBIT, EV_ABS)
            for code, (lo, hi, flat) in absinfo.items():
                fcntl.ioctl(self.fd, UI_SET_ABSBIT, code)
                fuzz = 16 if code in (ABS_X, ABS_Y, ABS_RX, ABS_RY) else 0
                fcntl.ioctl(self.fd, UI_ABS_SETUP, abs_setup_bytes(code, lo, hi, flat, fuzz))
        fcntl.ioctl(self.fd, UI_DEV_SETUP, setup_bytes(name, vendor, product))
        fcntl.ioctl(self.fd, UI_DEV_CREATE)
        self.real = True

    def emit(self, events: list[tuple[int, int, int]]):
        with self.lock:
            for e in events:
                os.write(self.fd, event_bytes(*e))
            os.write(self.fd, event_bytes(EV_SYN, SYN_REPORT, 0))

    def close(self):
        try:
            fcntl.ioctl(self.fd, UI_DEV_DESTROY)
            os.close(self.fd)
        except OSError:
            pass


class FakeDevice:
    real = False

    def __init__(self, name: str, **_):
        self.name = name
        self.recent: list[tuple[int, int, int]] = []

    def emit(self, events):
        self.recent = (self.recent + list(events))[-50:]
        log.debug("%s %s", self.name, events)

    def close(self):
        pass


def make(name: str, vendor: int, product: int, **kw):
    try:
        return UInputDevice(name, vendor, product, **kw)
    except (OSError, AttributeError) as e:
        log.warning("uinput unavailable for %s (%s); phone input will be logged only", name, e)
        return FakeDevice(name)


AXIS_MAX = 32767
TRIGGER_MAX = 255


MAX_PADS = 4
PAD_GRACE = 30.0  # seconds a phone's pad survives a dropped connection, so a Wi-Fi blip doesn't renumber players


def fold(s: str) -> str:
    """Text a US keyboard can type: accents dropped (é -> e, ñ -> n), the rest skipped later."""
    s = unicodedata.normalize("NFKD", s.replace("ß", "ss"))
    return "".join(ch for ch in s if not unicodedata.combining(ch))


class Input:
    """The phones' virtual devices: one shared keyboard and touchpad, and a gamepad per phone (up to four)."""

    def __init__(self):
        self.keyboard = make("Couch Phone Keyboard", 0x1209, 0xC001, keys=sorted(set(KEYS.values())))
        self.mouse = make("Couch Phone Touchpad", 0x1209, 0xC002, keys=list(MOUSE_BUTTONS.values()), rels=[REL_X, REL_Y, REL_WHEEL])
        self.pads: dict[int, object] = {}  # slot (1-4) -> device
        self.owners: dict[str, int] = {}  # phone (token digest) -> slot
        self._timers: dict[int, threading.Timer] = {}
        self._lock = threading.Lock()

    @property
    def available(self) -> bool:
        return bool(getattr(self.keyboard, "real", False))

    @property
    def pad(self):
        """The first phone's pad (simple clients and tests)."""
        return self.pad_for(1)

    @pad.setter
    def pad(self, device) -> None:
        self.pads[1] = device

    def pad_for(self, slot: int):
        with self._lock:
            if slot not in self.pads:
                # Reported as an Xbox 360 pad so games and Steam Input map it.
                self.pads[slot] = make(
                    f"Couch Phone Controller {slot}", 0x045E, 0x028E,
                    keys=list(PAD_BUTTONS.values()),
                    absinfo={ABS_X: (-AXIS_MAX, AXIS_MAX, 128), ABS_Y: (-AXIS_MAX, AXIS_MAX, 128), ABS_RX: (-AXIS_MAX, AXIS_MAX, 128), ABS_RY: (-AXIS_MAX, AXIS_MAX, 128), ABS_Z: (0, TRIGGER_MAX, 0), ABS_RZ: (0, TRIGGER_MAX, 0), ABS_HAT0X: (-1, 1, 0), ABS_HAT0Y: (-1, 1, 0)},
                )
            return self.pads[slot]

    def claim(self, owner: str) -> int | None:
        """The pad slot for a phone: its old one if it just reconnected, else the lowest free one. None when four are taken."""
        with self._lock:
            if owner in self.owners:
                slot = self.owners[owner]
                t = self._timers.pop(slot, None)
                if t:
                    t.cancel()
                return slot
            used = set(self.owners.values())
            slot = next((n for n in range(1, MAX_PADS + 1) if n not in used), None)
            if slot is not None:
                self.owners[owner] = slot
            return slot

    def let_go(self, owner: str, grace: float = PAD_GRACE) -> None:
        """A phone disconnected: its pad goes away after the grace period unless it comes back."""
        with self._lock:
            slot = self.owners.get(owner)
            if slot is None:
                return

            def drop():
                with self._lock:
                    if self.owners.get(owner) == slot:
                        del self.owners[owner]
                        dev = self.pads.pop(slot, None)
                        self._timers.pop(slot, None)
                        if dev:
                            dev.close()

            t = threading.Timer(grace, drop)
            t.daemon = True
            self._timers[slot] = t
            t.start()

    def forget_waiting(self) -> None:
        """Drop the pads kept for phones that disconnected (a new PIN means they aren't coming back)."""
        with self._lock:
            for slot, t in list(self._timers.items()):
                t.cancel()
                del self._timers[slot]
                for owner, s in list(self.owners.items()):
                    if s == slot:
                        del self.owners[owner]
                dev = self.pads.pop(slot, None)
                if dev:
                    dev.close()

    def recent(self) -> dict:
        """What the logging devices received (simulated box and tests only)."""
        out = {f"pad{n}": [list(e) for e in getattr(d, "recent", [])] for n, d in sorted(self.pads.items())}
        out["keyboard"] = [list(e) for e in getattr(self.keyboard, "recent", [])]
        out["mouse"] = [list(e) for e in getattr(self.mouse, "recent", [])]
        return out

    def handle(self, msg: dict, held: dict | None = None, slot: int = 1) -> None:
        """Applies one phone message. `held` tracks what that phone is holding, for release()."""
        held = {} if held is None else held
        t = msg.get("t")
        if t == "btn" and msg.get("b") in PAD_BUTTONS:
            ev = (EV_KEY, PAD_BUTTONS[msg["b"]])
            self._set(slot, ev, 1 if msg.get("down") else 0, held)
        elif t == "dpad" and msg.get("d") in DPAD:
            code, val = DPAD[msg["d"]]
            self._set(slot, (EV_ABS, code), val if msg.get("down") else 0, held)
        elif t == "axis" and msg.get("a") in PAD_AXES:
            try:
                v = max(-1.0, min(1.0, float(msg.get("v", 0))))
            except (TypeError, ValueError):
                return
            if v != v:  # NaN
                return
            if msg["a"] in ("lt", "rt"):
                self._set(slot, (EV_ABS, PAD_AXES[msg["a"]]), int(max(0.0, v) * TRIGGER_MAX), held)
            else:
                self._set(slot, (EV_ABS, PAD_AXES[msg["a"]]), int(v * AXIS_MAX), held)
        elif t == "key" and msg.get("k") in KEYS:
            code = KEYS[msg["k"]]
            self.keyboard.emit([(EV_KEY, code, 1)])
            self.keyboard.emit([(EV_KEY, code, 0)])
        elif t == "text":
            self.type_text(str(msg.get("s", ""))[:500])
        elif t == "move":
            dx, dy = _int(msg.get("dx")), _int(msg.get("dy"))
            self.mouse.emit([(EV_REL, REL_X, max(-200, min(200, dx))), (EV_REL, REL_Y, max(-200, min(200, dy)))])
        elif t == "scroll":
            self.mouse.emit([(EV_REL, REL_WHEEL, max(-10, min(10, _int(msg.get("dy")))))])
        elif t == "click" and msg.get("b", "left") in MOUSE_BUTTONS:
            code = MOUSE_BUTTONS[msg.get("b", "left")]
            self.mouse.emit([(EV_KEY, code, 1)])
            self.mouse.emit([(EV_KEY, code, 0)])

    def _set(self, slot: int, ev: tuple[int, int], value: int, held: dict) -> None:
        self.pad_for(slot).emit([(ev[0], ev[1], value)])
        if value:
            held[ev] = value
        else:
            held.pop(ev, None)

    def release(self, held: dict, slot: int = 1) -> None:
        """Lets go of everything a phone was holding (it disconnected mid-press)."""
        if held and slot in self.pads:
            for (kind, code) in list(held):
                self.pads[slot].emit([(kind, code, 0)])
        held.clear()

    def type_text(self, s: str) -> None:
        shift = KEYS["leftshift"]
        for ch in fold(s):
            if ch not in CHAR_KEYS:
                continue  # emoji and other symbols can't be typed through a US layout
            code, needs_shift = CHAR_KEYS[ch]
            seq = [(EV_KEY, shift, 1)] if needs_shift else []
            seq += [(EV_KEY, code, 1), (EV_KEY, code, 0)]
            seq += [(EV_KEY, shift, 0)] if needs_shift else []
            for e in seq:
                self.keyboard.emit([e])

    def close(self):
        for t in self._timers.values():
            t.cancel()
        for d in (*self.pads.values(), self.keyboard, self.mouse):
            d.close()


def _int(v) -> int:
    try:
        return int(v)
    except (TypeError, ValueError, OverflowError):
        return 0


# ---------- HDMI-CEC ----------

def cec_device() -> str | None:
    """The kernel CEC device. COUCH_CEC_DEVICE picks one when a box has several (or an unusual path)."""
    forced = os.environ.get("COUCH_CEC_DEVICE")
    if forced:
        return forced if os.path.exists(forced) else None
    return next((f"/dev/cec{i}" for i in range(4) if os.path.exists(f"/dev/cec{i}")), None)


def cec_backend() -> str | None:
    """cec-ctl (v4l-utils, kernel CEC devices such as the Steam Deck dock) or cec-client (libcec, USB adapters)."""
    if shutil.which("cec-ctl") and cec_device():
        return "cec-ctl"
    if shutil.which("cec-client"):
        return "cec-client"
    return None


def cec_commands(action: str, backend: str) -> list[list[str]]:
    if backend == "cec-ctl":
        dev = cec_device() or "/dev/cec0"
        base = ["cec-ctl", "-d", dev, "--playback"]
        return {
            # Image View On wakes the TV; Active Source (broadcast) makes it switch to this input.
            "on": [[*base, "--to", "0", "--image-view-on"], [*base, "--to", "15", "--active-source", "phys-addr=$(PHYS)"]],
            "standby": [[*base, "--to", "0", "--standby"]],
        }.get(action, [])
    if backend == "cec-client":
        cmd = {"on": "on 0\nas", "standby": "standby 0"}.get(action)
        return [["sh", "-c", f"printf '{cmd}\\n' | cec-client -s -d 1"]] if cmd else []
    return []


def cec(action: str) -> dict:
    backend = cec_backend()
    if not backend:
        return {"ok": False, "message": "No HDMI-CEC device found. Most PC graphics cards don't support CEC; a USB-CEC adapter or the Steam Deck dock does."}
    phys = cec_physical_address() if backend == "cec-ctl" else None
    for argv in cec_commands(action, backend):
        if any("$(PHYS)" in a for a in argv):
            if not phys:
                continue  # without our physical address we can't claim Active Source; Image View On still wakes the TV
            argv = [a.replace("$(PHYS)", phys) for a in argv]
        try:
            subprocess.run(argv, capture_output=True, timeout=8)
        except (OSError, subprocess.TimeoutExpired) as e:
            return {"ok": False, "message": str(e)}
    return {"ok": True, "backend": backend}


def cec_physical_address() -> str | None:
    """Our CEC physical address (e.g. 1.0.0.0), read from the adapter."""
    dev = cec_device()
    if not dev:
        return None
    try:
        out = subprocess.run(["cec-ctl", "-d", dev], capture_output=True, text=True, timeout=5).stdout
    except (OSError, subprocess.TimeoutExpired):
        return None
    import re

    m = re.search(r"Physical Address\s*:\s*([0-9a-f]\.[0-9a-f]\.[0-9a-f]\.[0-9a-f])", out, re.I)
    return m.group(1) if m and m.group(1) != "f.f.f.f" else None


# ---------- Power ----------

def power(action: str, cec_enabled: bool = True) -> dict:
    cmds = {"sleep": ["systemctl", "suspend"], "restart": ["systemctl", "reboot"], "shutdown": ["systemctl", "poweroff"]}
    if action not in cmds:
        return {"ok": False, "message": "unknown action"}
    if os.environ.get("COUCH_SIM") == "1":
        # A simulated box must never power off the computer it runs on.
        tool = shutil.which("systemctl") or ""
        if not tool.startswith(os.environ.get("COUCH_SIM_DIR", "/nonexistent") + "/"):
            return {"ok": False, "message": "Simulated box: refusing to use the real systemctl."}
    # On sleep the couch-cec-sleep unit already sends standby; only shutdown needs it here.
    if action == "shutdown" and cec_enabled:
        cec("standby")
    subprocess.Popen(cmds[action], start_new_session=True)
    return {"ok": True}
