"""Valve's KeyValues formats.

Text VDF (libraryfolders.vdf, appmanifest_*.acf, localconfig.vdf) and binary
VDF (userdata/<id>/config/shortcuts.vdf, where non-Steam games live).
Standard library only.
"""
from __future__ import annotations

import binascii
import struct


def loads(text: str) -> dict:
    """Parse text VDF into nested dicts. Keys keep their case; use get_ci() to look up."""
    tokens = _tokens(text)
    root: dict = {}
    stack = [root]
    key = None
    for tok in tokens:
        if tok == "{":
            child: dict = {}
            stack[-1][key] = child
            stack.append(child)
            key = None
        elif tok == "}":
            if len(stack) > 1:
                stack.pop()
            key = None
        elif key is None:
            key = tok
        else:
            stack[-1][key] = tok
            key = None
    return root


def _tokens(text: str):
    i, n = 0, len(text)
    while i < n:
        c = text[i]
        if c in " \t\r\n":
            i += 1
        elif c == "/" and text.startswith("//", i):
            while i < n and text[i] != "\n":
                i += 1
        elif c in "{}":
            yield c
            i += 1
        elif c == '"':
            i += 1
            out = []
            while i < n and text[i] != '"':
                if text[i] == "\\" and i + 1 < n:
                    out.append({"n": "\n", "t": "\t", "\\": "\\", '"': '"'}.get(text[i + 1], text[i + 1]))
                    i += 2
                else:
                    out.append(text[i])
                    i += 1
            i += 1
            yield "".join(out)
        else:
            start = i
            while i < n and text[i] not in ' \t\r\n{}"':
                i += 1
            yield text[start:i]


def get_ci(d: dict, *path: str, default=None):
    """Case-insensitive nested lookup: get_ci(cfg, 'UserLocalConfigStore', 'Software')."""
    cur = d
    for p in path:
        if not isinstance(cur, dict):
            return default
        lower = {k.lower(): v for k, v in cur.items()}
        if p.lower() not in lower:
            return default
        cur = lower[p.lower()]
    return cur


# ---------- Binary VDF (shortcuts.vdf) ----------

_MAP, _STR, _INT, _END = b"\x00", b"\x01", b"\x02", b"\x08"


def binary_loads(data: bytes) -> dict:
    pos = 0

    def cstr() -> str:
        nonlocal pos
        end = data.index(b"\x00", pos)
        s = data[pos:end].decode("utf-8", "replace")
        pos = end + 1
        return s

    def read_map() -> dict:
        nonlocal pos
        out: dict = {}
        while pos < len(data):
            t = data[pos : pos + 1]
            pos += 1
            if t == _END:
                return out
            name = cstr()
            if t == _MAP:
                out[name] = read_map()
            elif t == _STR:
                out[name] = cstr()
            elif t == _INT:
                out[name] = struct.unpack_from("<i", data, pos)[0]
                pos += 4
            else:
                raise ValueError(f"unknown binary VDF type {t!r} at {pos - 1}")
        return out

    return read_map()


def binary_dumps(d: dict) -> bytes:
    out = bytearray()

    def write_map(m: dict):
        for k, v in m.items():
            key = str(k).encode("utf-8") + b"\x00"
            if isinstance(v, dict):
                out.extend(_MAP + key)
                write_map(v)
            elif isinstance(v, bool) or isinstance(v, int):
                out.extend(_INT + key + struct.pack("<i", int(v)))
            else:
                out.extend(_STR + key + str(v).encode("utf-8") + b"\x00")
        out.extend(_END)

    write_map(d)
    return bytes(out)


def shortcut_appid(exe: str, name: str) -> int:
    """The id Steam gives a non-Steam shortcut (signed 32-bit, as stored in shortcuts.vdf)."""
    crc = binascii.crc32((exe + name).encode("utf-8")) & 0xFFFFFFFF
    unsigned = crc | 0x80000000
    return struct.unpack("<i", struct.pack("<I", unsigned))[0]


def shortcut_rungameid(appid: int) -> int:
    """The 64-bit id used in steam://rungameid/ for a shortcut."""
    return ((appid & 0xFFFFFFFF) << 32) | 0x02000000
