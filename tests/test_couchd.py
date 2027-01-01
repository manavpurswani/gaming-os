"""Standard-library tests: python3 -m unittest discover -s tests"""
import io
import json
import os
import struct
import sys
import tempfile
import threading
import time
import unittest
from contextlib import redirect_stdout
from unittest import mock
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
os.environ["COUCH_CONFIG_DIR"] = tempfile.mkdtemp()

from couchd import agent, devices, library, server, vdf  # noqa: E402

# Tests never touch a real /dev/uinput, even on a Linux machine that allows it.
devices.make = lambda name, *a, **kw: devices.FakeDevice(name)


def fake_input():
    return devices.Input()


class VdfTests(unittest.TestCase):
    def test_text(self):
        d = vdf.loads('// comment\n"libraryfolders"\n{\n "0"\n {\n  "path"  "/home/deck/.local/share/Steam"\n  "apps" { "570" "123" }\n }\n "1" { "path" "/run/media/sd\\\\card" }\n}')
        self.assertEqual(d["libraryfolders"]["0"]["path"], "/home/deck/.local/share/Steam")
        self.assertEqual(d["libraryfolders"]["1"]["path"], "/run/media/sd\\card")
        self.assertEqual(vdf.get_ci(d, "LibraryFolders", "0", "APPS", "570"), "123")

    def test_binary_roundtrip(self):
        data = {"shortcuts": {"0": {"appid": -123456, "AppName": "Celeste", "Exe": '"/games/celeste"', "IsHidden": 0, "tags": {"0": "Favorite"}}}}
        self.assertEqual(vdf.binary_loads(vdf.binary_dumps(data)), data)

    def test_shortcut_ids(self):
        a = vdf.shortcut_appid('"/opt/couch/bin/couch-ui"', "Couch")
        self.assertEqual(a, vdf.shortcut_appid('"/opt/couch/bin/couch-ui"', "Couch"))
        self.assertLess(a, 0)  # high bit set, stored signed
        self.assertEqual(vdf.shortcut_rungameid(a) & 0xFFFFFFFF, 0x02000000)


class SteamScanTests(unittest.TestCase):
    def setUp(self):
        self.home = Path(tempfile.mkdtemp())
        root = self.home / ".local/share/Steam"
        (root / "steamapps").mkdir(parents=True)
        lib2 = self.home / "sdcard"
        (lib2 / "steamapps").mkdir(parents=True)
        (root / "steamapps/libraryfolders.vdf").write_text(f'"libraryfolders" {{ "0" {{ "path" "{root}" }} "1" {{ "path" "{lib2}" }} }}')
        (root / "steamapps/appmanifest_620.acf").write_text('"AppState" { "appid" "620" "name" "Portal 2" }')
        (root / "steamapps/appmanifest_1493710.acf").write_text('"AppState" { "appid" "1493710" "name" "Proton Experimental" }')
        (lib2 / "steamapps/appmanifest_413150.acf").write_text('"AppState" { "appid" "413150" "name" "Stardew Valley" }')
        cfg = root / "userdata/1234/config"
        cfg.mkdir(parents=True)
        (cfg / "localconfig.vdf").write_text('"UserLocalConfigStore" { "Software" { "Valve" { "Steam" { "apps" { "620" { "LastPlayed" "1764000000" } } } } } }')
        (cfg / "shortcuts.vdf").write_bytes(vdf.binary_dumps({"shortcuts": {"0": {"appid": vdf.shortcut_appid("x", "Emulator"), "AppName": "Emulator", "Exe": "x"}}}))
        self._home = library.HOME
        library.HOME = self.home

    def tearDown(self):
        library.HOME = self._home

    def test_scan(self):
        games = {g.title: g for g in library.steam_games()}
        self.assertEqual(set(games), {"Portal 2", "Stardew Valley", "Emulator"})  # Proton filtered out
        self.assertEqual(games["Portal 2"].last_played, 1764000000)
        self.assertEqual(games["Portal 2"].launch[-1], "steam://rungameid/620")
        self.assertTrue(games["Emulator"].launch[-1].startswith("steam://rungameid/"))
        self.assertNotIn("launch", games["Portal 2"].public())


class SearchTests(unittest.TestCase):
    items = [library.Item("steam:1", "game", "steam", "Baldur's Gate 3"), library.Item("steam:2", "game", "steam", "Hollow Knight"), library.Item("service:netflix", "watch", "service", "Netflix")]

    def test_owned(self):
        self.assertEqual(library.search_owned("baldurs gate", self.items)[0]["title"], "Baldur's Gate 3")
        self.assertEqual(library.search_owned("holow knight", self.items)[0]["title"], "Hollow Knight")
        self.assertEqual(library.search_owned("zelda", self.items), [])

    def test_watch_without_key(self):
        r = library.where_to_watch("Dune", "", "AR", [])
        self.assertFalse(r["configured"])
        self.assertIn("justwatch.com/ar/search?q=Dune", r["fallback"])

    def test_browser_launch_flags(self):
        from unittest import mock

        with mock.patch.object(library.shutil, "which", lambda b: f"/usr/bin/{b}"):
            cmd = library.browser_launch("https://www.netflix.com", "chromium")
            ff = library.browser_launch("https://x.test", "firefox")
        self.assertEqual(ff[-2:], ["--kiosk", "https://x.test"])
        # An unknown browser setting is never run; Couch falls back to a known browser or xdg-open.
        bad = library.browser_launch("https://x.test", "rm -rf ~")
        self.assertNotIn("rm -rf ~", bad)
        self.assertIn(bad[0], {"xdg-open", "flatpak", *library.BROWSERS_BIN})
        self.assertIn("--app=https://www.netflix.com", cmd)


class DeviceTests(unittest.TestCase):
    def test_struct_sizes_match_the_kernel(self):
        self.assertEqual(len(devices.setup_bytes("x", 1, 2)), 92)
        self.assertEqual(len(devices.abs_setup_bytes(0, -1, 1)), 28)
        self.assertEqual(len(devices.event_bytes(1, 2, 3)), 24)

    def test_typing_uses_shift(self):
        inp = fake_input()
        inp.type_text("Hi!")
        codes = [(c, v) for _, c, v in inp.keyboard.recent]
        self.assertEqual(codes[:4], [(42, 1), (35, 1), (35, 0), (42, 0)])  # Shift+H
        self.assertIn((2, 1), codes)  # '!' is Shift+1

    def test_pad_messages(self):
        inp = fake_input()
        inp.handle({"t": "btn", "b": "a", "down": True})
        inp.handle({"t": "axis", "a": "lx", "v": -1})
        inp.handle({"t": "axis", "a": "rt", "v": 0.5})
        self.assertEqual(inp.pad.recent, [(1, 0x130, 1), (3, 0, -32767), (3, 5, 127)])

    def test_dpad_has_no_fuzz(self):
        # fuzz is the 6th int in input_absinfo; a non-zero fuzz on -1..1 axes swallows presses
        self.assertEqual(struct.unpack("HHiiiiii", devices.abs_setup_bytes(0x10, -1, 1))[5], 0)
        self.assertEqual(struct.unpack("HHiiiiii", devices.abs_setup_bytes(0x00, -32767, 32767, 128, 16))[5], 16)

    def test_cec_commands(self):
        self.assertIn("--image-view-on", devices.cec_commands("on", "cec-ctl")[0])
        self.assertIn("standby 0", devices.cec_commands("standby", "cec-client")[0][-1])
        self.assertEqual(devices.cec_commands("dance", "cec-ctl"), [])


class HeldInputTests(unittest.TestCase):
    def test_release_lets_go_of_everything_a_phone_held(self):
        inp = fake_input()
        sent = []
        inp.pad = type("Pad", (), {"emit": lambda self, evs: sent.extend(evs)})()
        held = {}
        inp.handle({"t": "btn", "b": "a", "down": True}, held)
        inp.handle({"t": "axis", "a": "lx", "v": 0.8}, held)
        inp.handle({"t": "btn", "b": "b", "down": True}, held)
        inp.handle({"t": "btn", "b": "b", "down": False}, held)
        self.assertEqual(len(held), 2)
        sent.clear()
        inp.release(held)
        self.assertEqual(held, {})
        self.assertTrue(sent and all(value == 0 for (_, _, value) in sent))
        self.assertEqual(len(sent), 2)


class PhonePadTests(unittest.TestCase):
    def test_each_phone_gets_its_own_controller_up_to_four(self):
        inp = fake_input()
        slots = [inp.claim(f"phone{i}") for i in range(5)]
        self.assertEqual(slots, [1, 2, 3, 4, None])
        inp.handle({"t": "btn", "b": "a", "down": True}, slot=3)
        self.assertEqual(inp.pads[3].recent, [(1, 0x130, 1)])
        self.assertNotIn((1, 0x130, 1), inp.pads[1].recent if 1 in inp.pads else [])

    def test_a_dropped_phone_keeps_its_number_for_a_moment_then_frees_it(self):
        inp = fake_input()
        self.assertEqual(inp.claim("a"), 1)
        self.assertEqual(inp.claim("b"), 2)
        inp.let_go("a", grace=0.2)
        self.assertEqual(inp.claim("a"), 1)  # came back in time: still player 1
        inp.let_go("a", grace=0.05)
        time.sleep(0.2)
        self.assertEqual(inp.claim("c"), 1)  # gone: the slot is free again

    def test_a_new_pin_frees_the_numbers_kept_for_dropped_phones(self):
        inp = fake_input()
        inp.claim("a")
        inp.claim("b")
        inp.let_go("a", grace=60)
        inp.forget_waiting()
        self.assertEqual(inp.claim("c"), 1)  # a's slot is free at once
        self.assertEqual(inp.owners["b"], 2)  # b is still connected and keeps its number

    def test_bad_values_are_ignored(self):
        inp = fake_input()
        inp.handle({"t": "axis", "a": "lx", "v": "nan"})
        inp.handle({"t": "axis", "a": "lx", "v": [1]})
        inp.handle({"t": "move", "dx": "x", "dy": None})
        self.assertEqual(inp.mouse.recent, [(2, 0, 0), (2, 1, 0)])

    def test_accents_are_folded_for_the_us_keyboard(self):
        self.assertEqual(devices.fold("Mañana café"), "Manana cafe")


class AgentTests(unittest.TestCase):
    def test_launch_goes_through_the_agent_and_rejects_bad_requests(self):
        with tempfile.TemporaryDirectory() as tmp:
            old = os.environ.get("XDG_RUNTIME_DIR")
            os.environ["XDG_RUNTIME_DIR"] = tmp
            try:
                self.assertFalse(agent.send(["true"]))  # no agent running: couchd launches itself
                self.assertIsNone(agent.valid_argv("rm -rf /"))
                self.assertIsNone(agent.valid_argv([]))
                self.assertEqual(agent.valid_argv(["flatpak", "run", "x"]), ["flatpak", "run", "x"])
            finally:
                if old is None:
                    os.environ.pop("XDG_RUNTIME_DIR", None)
                else:
                    os.environ["XDG_RUNTIME_DIR"] = old


class WebSocketTests(unittest.TestCase):
    def test_accept_key(self):  # example from RFC 6455
        self.assertEqual(server.ws_accept_key("dGhlIHNhbXBsZSBub25jZQ=="), "s3pPLMBiTxaQ9kYGzzhZRbK+xOo=")

    def test_masked_frame(self):
        payload, mask = b'{"t":"btn"}', b"\x01\x02\x03\x04"
        masked = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
        frame = struct.pack("!BB", 0x81, 0x80 | len(payload)) + mask + masked
        self.assertEqual(server.ws_read(io.BytesIO(frame)), (1, payload))
        self.assertEqual(server.ws_encode("hi")[:2], b"\x81\x02")


class SimWorld:
    """A simulated box in a temp folder (couchd.sim), with the scanners pointed at it."""

    @classmethod
    def enter(cls):
        from couchd import sim

        cls.world = Path(tempfile.mkdtemp())
        cls.home = sim.build(cls.world)
        cls._saved = (library.HOME, dict(os.environ))
        library.HOME = cls.home
        env = sim.env_for(cls.world)
        for k in ("PATH", "XDG_RUNTIME_DIR", "COUCH_CEC_DEVICE", "COUCH_SIM", "COUCH_SIM_DIR", "COUCH_SIM_LOG"):
            os.environ[k] = env[k]
        library.DEMO = True

    @classmethod
    def leave(cls):
        library.HOME, env = cls._saved
        os.environ.clear()
        os.environ.update(env)
        library.DEMO = False

    @classmethod
    def calls(cls):
        return (cls.world / "calls.log").read_text().splitlines()


class SteamShortcutTests(unittest.TestCase):
    def setUp(self):
        SimWorld.enter()
        from couchd import __main__ as cli

        self.cli = cli
        self.p = mock.patch.object(cli, "steam_running", return_value=False)
        self.p.start()
        self.file = library.shortcut_files(library.steam_roots()[0])[0]

    def tearDown(self):
        self.p.stop()
        SimWorld.leave()

    def names(self):
        sc = vdf.get_ci(vdf.binary_loads(self.file.read_bytes()), "shortcuts")
        return sorted(sc), [s["AppName"] for s in sc.values()]

    def test_uninstall_takes_couch_out_of_steam_and_keeps_the_rest(self):
        with redirect_stdout(io.StringIO()):
            self.assertEqual(self.cli.remove_from_steam(), 0)
        keys, names = self.names()
        self.assertNotIn("Couch", names)
        self.assertIn("ES-DE", names)
        self.assertEqual(keys, [str(i) for i in range(len(keys))])
        with redirect_stdout(io.StringIO()):
            self.cli.add_to_steam()
            self.cli.add_to_steam()  # running the installer twice adds it once
        self.assertEqual(self.names()[1].count("Couch"), 1)

    def test_steam_running_blocks_edits(self):
        self.p.stop()
        with mock.patch.object(self.cli, "steam_running", return_value=True), redirect_stdout(io.StringIO()):
            self.assertEqual(self.cli.add_to_steam(), 1)
            self.assertEqual(self.cli.remove_from_steam(), 1)
        self.p.start()


class SimScanTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        SimWorld.enter()
        cls.items = {i.title: i for i in library.scan({"services": ["netflix", "spotify"], "browser": "auto"})}

    @classmethod
    def tearDownClass(cls):
        SimWorld.leave()

    def test_every_store_is_found_and_tools_are_not(self):
        sources = {i.source for i in self.items.values()}
        self.assertTrue({"steam", "shortcut", "heroic", "lutris", "retroarch", "service", "flatpak"} <= sources)
        self.assertNotIn("Proton Experimental", self.items)
        self.assertNotIn("Couch", self.items)  # its own Steam shortcut
        self.assertNotIn("Chromium", self.items)  # browsers aren't apps on the home screen
        self.assertNotIn("Uninstalled Thing", self.items)
        self.assertNotIn("Spotify", [i.title for i in self.items.values() if i.source == "service"])  # the native app wins

    def test_cover_art_comes_from_every_place_it_lives(self):
        for title in ("Lantern Drift", "Comet Quest", "Brick Bandits", "Space Mole: Deep Dig"):
            it = self.items[title]
            self.assertTrue(it.art.startswith("/api/art?id="), title)
            self.assertTrue(Path(it.art_path).is_file(), title)
        self.assertNotIn("art_path", self.items["Lantern Drift"].public())
        self.assertEqual(self.items["ES-DE"].art, "")

    def test_hero_logo_and_playtime_like_a_steam_library(self):
        ld = self.items["Lantern Drift"]
        self.assertTrue(ld.hero.endswith("&kind=hero") and Path(ld.hero_path).name == "library_hero.jpg")
        self.assertTrue(ld.logo.endswith("&kind=logo") and Path(ld.logo_path).name == "logo.png")
        self.assertEqual(ld.playtime, 2870)
        self.assertTrue(self.items["Comet Quest"].hero_path.endswith("_hero.jpg"))  # grid art for a non-Steam game
        self.assertTrue(self.items["Pixel Knight"].hero_path.endswith(".png") and not self.items["Pixel Knight"].logo)  # a RetroArch snap, no logo
        self.assertEqual(self.items["Brick Bandits"].hero, "")  # Lutris keeps covers only
        pub = ld.public()
        self.assertFalse({"hero_path", "logo_path", "art_path"} & pub.keys())

    def test_retroarch_uses_the_playlist_default_core_for_detect(self):
        argv = self.items["Pixel Knight"].launch
        self.assertEqual(argv[:3], ["flatpak", "run", "org.libretro.RetroArch"])
        self.assertEqual(argv[3], "-L")
        self.assertTrue(argv[4].endswith("sim_libretro.so"))
        self.assertEqual(library.thumb_name('A: B/C?'), "A_ B_C_")

    def test_play_history_from_steam_shortcuts_and_lutris(self):
        self.assertGreater(self.items["Lantern Drift"].last_played, self.items["Orbit Garden"].last_played)
        self.assertGreater(self.items["Brick Bandits"].last_played, 0)
        self.assertGreater(self.items["Comet Quest"].last_played, 0)

    def test_launches_power_and_cec_go_through_the_simulated_tools(self):
        library.launch(self.items["Lantern Drift"])
        library.launch(self.items["Netflix"])
        self.assertTrue(devices.power("sleep")["ok"])
        self.assertTrue(devices.cec("standby")["ok"])
        time.sleep(0.3)
        calls = SimWorld.calls()
        self.assertIn("steam steam://rungameid/3900010", calls)
        self.assertTrue(any(c.startswith("flatpak run org.chromium.Chromium --app=https://www.netflix.com") for c in calls))
        self.assertIn("systemctl suspend", calls)
        self.assertTrue(any(c.endswith("--to 0 --standby") for c in calls))

    def test_youtube_opens_the_tv_interface_or_vacuumtube_when_installed(self):
        yt = next(i for i in library.scan({"services": ["youtube"], "browser": "auto"}) if i.id == "service:youtube")
        self.assertIn("--app=https://www.youtube.com/tv", yt.launch)
        self.assertTrue(any(a.startswith("--user-agent=") for a in yt.launch))  # the TV page only opens for a TV
        tsv = SimWorld.world / "flatpaks.tsv"
        before = tsv.read_text()
        tsv.write_text(before + f"{library.VACUUMTUBE}\tVacuumTube\n")
        try:
            items = library.scan({"services": ["youtube", "netflix"], "browser": "auto"})
            yt2 = next(i for i in items if i.id == "service:youtube")
            self.assertEqual(yt2.launch, ["flatpak", "run", library.VACUUMTUBE])
            self.assertNotIn(f"flatpak:{library.VACUUMTUBE}", [i.id for i in items])  # one YouTube tile, not two
        finally:
            tsv.write_text(before)

    def test_a_simulated_box_never_uses_the_real_systemctl(self):
        old = os.environ["PATH"]
        os.environ["PATH"] = "/usr/bin:/bin"
        try:
            self.assertFalse(devices.power("shutdown")["ok"])
        finally:
            os.environ["PATH"] = old


class ServerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        SimWorld.enter()
        server.APP = server.App()
        cls.httpd = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        cls.port = cls.httpd.server_address[1]
        server.APP.port = cls.port
        threading.Thread(target=cls.httpd.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()
        SimWorld.leave()

    def req(self, path, body=None):
        r = urllib.request.Request(f"http://127.0.0.1:{self.port}{path}", data=json.dumps(body).encode() if body is not None else None, headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(r, timeout=5) as resp:
            return json.loads(resp.read())

    def test_state_and_library(self):
        st = self.req("/api/state")
        self.assertTrue(st["demo"])
        self.assertEqual(len(st["pin"]), 6)
        self.assertTrue(st["remote_url"].endswith(f":{self.port}/remote"))  # the port really served
        lib = self.req("/api/library")
        self.assertTrue(any(i["title"] == "Lantern Drift" for i in lib["items"]))
        self.assertTrue(all("launch" not in i and "art_path" not in i for i in lib["items"]))

    def test_loopback_only_server_does_not_advertise_a_lan_address(self):
        self.assertEqual(server.remote_url("127.0.0.1", 4450), "http://127.0.0.1:4450/remote")
        with mock.patch.object(server, "lan_ip", return_value="192.168.1.20"):
            self.assertEqual(server.remote_url("0.0.0.0", 7788), "http://192.168.1.20:7788/remote")

    def test_art_serves_the_hero_and_logo_too(self):
        q = urllib.parse.quote("steam:3900010", safe="")
        for kind, magic in (("hero", b"\xff\xd8"), ("logo", b"\x89PNG")):
            with urllib.request.urlopen(f"http://127.0.0.1:{self.port}/api/art?id={q}&kind={kind}", timeout=5) as r:
                self.assertEqual(r.read(4)[:len(magic)], magic)
        with self.assertRaises(urllib.error.HTTPError):
            urllib.request.urlopen(f"http://127.0.0.1:{self.port}/api/art?id=service%3Anetflix&kind=hero", timeout=5)

    def test_launch_records_recent(self):
        self.req("/api/launch", {"id": "steam:3900030"})
        self.assertEqual(self.req("/api/library")["recent"][0]["id"], "steam:3900030")

    def test_kid_profile_opens_only_what_a_grown_up_allowed(self):
        def err(path, body):
            with self.assertRaises(urllib.error.HTTPError) as cm:
                self.req(path, body)
            return cm.exception.code, json.loads(cm.exception.read())

        kid = self.req("/api/profiles", {"action": "add", "name": "Kid"})["profiles"][-1]["id"]
        # No parent PIN yet: kid settings are refused.
        self.assertEqual(err("/api/profiles", {"action": "kid", "id": kid, "on": True})[0], 400)
        self.assertEqual(err("/api/parent", {"action": "set", "pin": "12a4"})[0], 400)
        self.req("/api/parent", {"action": "set", "pin": "4321"})
        st = self.req("/api/state")["settings"]
        self.assertTrue(st["parent_pin_set"])
        self.assertNotIn("parent_pin", st)  # never sent to the UI
        self.assertEqual(err("/api/profiles", {"action": "kid", "id": kid, "on": True, "parent": "0000"})[0], 403)
        self.req("/api/profiles", {"action": "kid", "id": kid, "on": True, "parent": "4321"})
        self.req("/api/profiles", {"action": "allow", "id": kid, "items": ["steam:3900050"], "parent": "4321"})
        code, body = err("/api/launch", {"id": "steam:3900010", "profile": kid})
        self.assertEqual(code, 403)
        self.assertIn("grown-up", body["message"])
        self.assertTrue(self.req("/api/launch", {"id": "steam:3900050", "profile": kid})["ok"])
        # Changing the PIN needs the old one; guessing locks it.
        self.assertEqual(err("/api/parent", {"action": "set", "pin": "1111", "current": "0000"})[0], 403)
        for _ in range(4):
            err("/api/parent", {"action": "check", "pin": "9999"})
        self.assertEqual(err("/api/parent", {"action": "check", "pin": "4321"})[1]["code"], "locked")
        server.APP.parent_locked_until = 0
        self.assertTrue(self.req("/api/parent", {"action": "check", "pin": "4321"})["ok"])
        self.req("/api/profiles", {"action": "delete", "id": kid, "parent": "4321"})
        server.APP.cfg["parent_pin"] = ""

    def test_ui_files_are_compressed_for_browsers_that_ask(self):
        import gzip

        index = (Path(server.__file__).parent / "web" / "index.html").read_bytes()
        r = urllib.request.urlopen(urllib.request.Request(f"http://127.0.0.1:{self.port}/", headers={"Accept-Encoding": "gzip"}), timeout=5)
        self.assertEqual(r.headers["Content-Encoding"], "gzip")
        self.assertEqual(gzip.decompress(r.read()), index)
        r = urllib.request.urlopen(f"http://127.0.0.1:{self.port}/", timeout=5)
        self.assertIsNone(r.headers["Content-Encoding"])
        self.assertEqual(r.read(), index)

    def test_odd_request_bodies_are_ignored_not_crashed_on(self):
        for body, length in ((b"[1, 2]", "6"), (b"\xff\xfe", "2"), (b"{}", "abc"), (b"{}", "-5")):
            req = urllib.request.Request(f"http://127.0.0.1:{self.port}/api/settings", data=body, method="POST", headers={"Content-Type": "application/json"})
            req.add_unredirected_header("Content-Length", length)
            try:
                with urllib.request.urlopen(req, timeout=5) as r:
                    self.assertEqual(r.status, 200)
            except urllib.error.HTTPError as e:
                self.assertLess(e.code, 500)
        self.assertEqual(self.req("/api/state")["version"], server.config.VERSION)  # still up

    def test_settings_file_is_private(self):
        self.req("/api/settings", {"region": "US"})
        self.assertEqual(server.config.path().stat().st_mode & 0o777, 0o600)

    def test_ui_sounds_are_on_by_default_and_can_be_turned_off(self):
        self.assertIs(self.req("/api/state")["settings"]["sounds"], True)
        self.req("/api/settings", {"sounds": False})
        self.assertIs(self.req("/api/state")["settings"]["sounds"], False)
        self.req("/api/settings", {"sounds": "loud"})  # not a yes or no: ignored
        self.assertIs(self.req("/api/state")["settings"]["sounds"], False)
        self.req("/api/settings", {"sounds": True})

    def test_art_is_served_only_for_known_items(self):
        with urllib.request.urlopen(f"http://127.0.0.1:{self.port}/api/art?id=steam%3A3900010", timeout=5) as r:
            self.assertEqual(r.headers["Content-Type"], "image/jpeg")
        for bad in ("../../etc/passwd", "steam%3A1", ""):
            with self.assertRaises(urllib.error.HTTPError):
                urllib.request.urlopen(f"http://127.0.0.1:{self.port}/api/art?id={bad}", timeout=5)

    def test_pairing(self):
        pin = self.req("/api/state")["pin"]
        with self.assertRaises(urllib.error.HTTPError):
            self.req("/api/pair", {"pin": "000000" if pin != "000000" else "111111"})
        self.assertIn("token", self.req("/api/pair", {"pin": pin}))

    def test_rejects_foreign_origin_and_free_form_browser(self):
        r = urllib.request.Request(f"http://127.0.0.1:{self.port}/api/settings", data=b'{"browser": "rm -rf ~"}', headers={"Content-Type": "application/json", "Origin": "https://evil.example"})
        with self.assertRaises(urllib.error.HTTPError) as e:
            urllib.request.urlopen(r, timeout=5)
        self.assertEqual(e.exception.code, 403)
        self.req("/api/settings", {"browser": "rm -rf ~"})
        self.assertNotEqual(server.APP.cfg["browser"], "rm -rf ~")

    def test_rejects_rebinding_host(self):
        r = urllib.request.Request(f"http://127.0.0.1:{self.port}/api/state", headers={"Host": "attacker.example"})
        with self.assertRaises(urllib.error.HTTPError):
            urllib.request.urlopen(r, timeout=5)


if __name__ == "__main__":
    unittest.main()
