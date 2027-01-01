# Couch

Couch is a free, open-source TV home screen that turns a living-room gaming PC running SteamOS, Bazzite or another Linux into a box that behaves like a console. You can drive it with a controller, a TV remote or your phone.

```bash
curl -fsSL https://raw.githubusercontent.com/manavpurswani/gaming-os/main/install.sh | bash
```

## Vision

- Boots into a **TV-first home screen** with large tiles for games from **Steam and other stores**, **streaming services**, **music** and a **browser**.
- Controlled with a **controller**, a **TV remote**, or your **phone**, which works as a full **gamepad, remote, keyboard and touchpad**.
- **One search** answers "where can I watch X" and "do I own a game called X".
- **Profiles**, instant **sleep and wake**, and the **TV turning on and off with the box** over HDMI-CEC.
- **Updates itself** and **installs in a few steps** from this public repo.
- A **layer over Steam, SteamOS or Bazzite**, not a new OS or kernel. Streaming quality is whatever each service allows in a Linux browser, which is often lower than on a TV's own apps (see Honest status).

## What's in it

| Piece | What it does |
|---|---|
| `couchd/` | A small server in Python 3, standard library only (SteamOS and Bazzite ship Python; nothing to `pip install`). |
| Library scanners | Steam games and play history, non-Steam shortcuts, Heroic (Epic, GOG), Lutris, RetroArch playlists, Flatpak apps, with art from each: for Steam games the capsule, the wide hero and the transparent logo that Steam keeps (or your own grid art), plus play time; covers from Lutris; box art and screenshots from RetroArch; app icons. Read-only. |
| Home screen | Continue, Favourites, Watch, Games, Music and Apps rows; a games grid filtered by store; per-profile favourites and recents; hide anything from Options. Readable from the couch: sizes follow the screen, with a larger-text setting. English and Spanish. Dims to a moving clock when idle, to spare OLED TVs. |
| Controller navigation | Arrow keys, TV remotes (which send arrow keys) and any gamepad through the browser's Gamepad API. A opens, B goes back, X favourites, Y searches, View opens Options, Start opens Settings, bumpers change section. Button hints on screen match your controller (Xbox, PlayStation, Nintendo or keyboard). |
| Phone | `http://<box>:7788/remote`, paired with a 6-digit PIN shown on the TV. Gamepad (two sticks, ABXY, d-pad, bumpers, triggers), remote (d-pad, OK, Back, Home, volume), keyboard and touchpad. Up to four phones each get their own virtual Xbox 360-style pad through Linux `uinput` (Player 1 to 4), so Steam Input and games see four controllers. Text typed on the phone goes straight into Couch's own boxes, accents included; in games it types on a US layout. |
| Search | Fuzzy search across everything installed, plus where-to-watch from TMDB (data by JustWatch) for your country, with a "Watch on Netflix" button when that service is on the box. Needs a free TMDB key. |
| Streaming tiles | Netflix, YouTube (TV interface), Prime Video, Disney+, HBO Max, Apple TV, Paramount+, Hulu, Crunchyroll, Twitch, Plex, Spotify, YouTube Music. Each opens full screen in Chrome, Chromium, Edge, Brave or Firefox. Installed TV apps such as Kodi, Jellyfin, Plex HTPC and Moonlight show up on their own. |
| YouTube | If [VacuumTube](https://flathub.org/apps/rocks.shy.VacuumTube) is installed (a free, MIT-licensed Flathub app built for YouTube on a TV, with controller support), the YouTube tile opens it. Otherwise the tile opens youtube.com/tv, YouTube's own interface for TVs and remotes, in the browser; YouTube only serves that page to TVs, so Couch starts the browser with a TV user agent. Many home-theater PC setups do the same, but it isn't something YouTube officially supports for desktop browsers. Settings suggests VacuumTube when it isn't installed. |
| TV control | HDMI-CEC through `cec-ctl` (kernel CEC, e.g. the Steam Deck dock) or `cec-client` (libcec, e.g. Pulse-Eight USB adapters). The TV goes to standby when the box sleeps and wakes with it. |
| Power | Sleep, restart and shut down from the home screen. |
| Kid profiles | A profile that shows only the games and apps a parent chose, with a 4-digit parent PIN to leave it. It hides things; it isn't a lock (Steam and the desktop are still there). For real limits use [Steam Families](https://help.steampowered.com/en/faqs/view/054C-3167-DD7F-49D4). |
| Updates | `couch update` or Settings → Updates: a fast-forward `git pull` and a service restart. |
| Steam integration | `couch add-to-steam` adds Couch as a non-Steam game, so it opens from Gaming Mode. |

## Install

On SteamOS, Bazzite or any systemd Linux with Python 3.10+ (git is used if it's there; otherwise the installer downloads an archive):

```bash
curl -fsSL https://raw.githubusercontent.com/manavpurswani/gaming-os/main/install.sh | bash
```

Then open **Couch** from your Steam library (Gaming Mode), or run `couch-ui` on the desktop. Add `--autostart` to the installer to open Couch whenever the desktop session starts.

The installer asks for `sudo` once, for two system changes: a udev rule so your user can create virtual controllers (needed for the phone gamepad), and two small units that send HDMI-CEC standby and wake with the PC. **On SteamOS, set a password first with `passwd`.** Skip both with `--no-sudo`.

See every step first, without changing anything:

```bash
curl -fsSL https://raw.githubusercontent.com/manavpurswani/gaming-os/main/install.sh | bash -s -- --dry-run
```

Run as your normal user, not with `sudo`. Running the installer again updates Couch and changes nothing else. It records every file and folder it creates in `~/.config/couch/installed.txt`.

Check what works on your machine:

```bash
couch doctor
```

Remove it with `~/.local/share/couch/uninstall.sh`. It removes exactly what the installer recorded, plus the Couch entry in Steam (close Steam first). Add `--keep-settings` to keep your settings for a reinstall, `--yes` to delete them without asking, or `--dry-run` to see what it would do.

## Honest status

There's no real living-room PC in this project's test setup yet. Couch is tested against a simulated box (below) that has fake Steam, Heroic, Lutris, RetroArch and Flatpak libraries, stand-in system tools and logging input devices. Anything that needs real hardware is marked so.

| Area | How it's tested |
|---|---|
| Steam / shortcuts / Heroic / Lutris / RetroArch / Flatpak scanning | Unit tests against the simulated box, built from the real file formats (Heroic paths checked against Heroic's source) |
| Home screen, search, settings, profiles, kid profiles, phone remote | End-to-end in a headless browser at 1920x1080 with the keyboard as a controller, and the phone at 390x844, with automated accessibility checks |
| install.sh and uninstall.sh | Run in throwaway Arch or Ubuntu (with git) and Fedora (without git) containers in CI: dry run, install, run again, uninstall, and a check that uninstall leaves the file list as it found it |
| Phone gamepad / keyboard / touchpad via uinput | Kernel structs and event encoding unit-tested; **needs hardware** (a real SteamOS or Bazzite box) |
| HDMI-CEC | Commands tested against a stand-in `cec-ctl`; **needs hardware** with CEC (most desktop GPUs have none; a Steam Deck dock or a USB-CEC adapter does) |
| Launching from inside Gaming Mode | Windows started outside Steam may not show or get focus in Gaming Mode, so `couch-ui` starts a small launcher agent inside the "Couch" shortcut's process and couchd launches through it (`couchd/agent.py`). Unit-tested; **needs hardware** to confirm in Gaming Mode |
| SteamOS updates | SteamOS 3.6+ resets `/etc` on update; the installer adds Couch's system files to `/etc/atomic-update.conf.d/couch.conf` so they're kept. **Needs hardware** to confirm |
| Streaming quality | Set by each service. Netflix plays up to 1080p in Chrome, Edge or Firefox on Linux but doesn't support it officially. Prime Video plays in standard definition on Linux. Disney+, Paramount+ and Hulu don't list Linux as supported. YouTube's TV interface tops out at 720p in a desktop browser. Couch can't change any of this |

Please open an issue with `couch doctor` output if anything misbehaves.

## Develop

```bash
python3 -m unittest discover -s tests                 # daemon tests, standard library only
cd ui && npx playwright test                           # end-to-end tests (starts its own simulated box)
tests/install/run.sh                                   # installer tests in Docker containers
python3 -m couchd sim                                  # a simulated box at http://127.0.0.1:7788 (see below)
cd ui && npm install && npm run dev                    # live UI against the simulated box
cd ui && npm run build                                 # writes the UI into couchd/web (committed, so boxes need no Node)
```

### The simulated box

`python3 -m couchd sim` builds a pretend living-room PC in a temporary folder and runs the real server against it: Steam (two library folders, play history, a Steam ROM Manager shortcut with grid art), Heroic, Lutris, RetroArch playlists and Flatpak apps, all with invented games. Each game has a capsule, a hero and a logo laid out the way Steam keeps them. `steam`, `flatpak`, `systemctl`, `cec-ctl` and the rest are stand-ins that only write what they were asked to do into `calls.log`, and phone input goes to logging devices. It never touches your real home folder or system, and it listens on 127.0.0.1 only. Options: `--port`, `--dir`, `--fresh`.

## Privacy and security

- Everything runs on the box. No accounts, no telemetry.
- Phones on your network can only control the box after entering the PIN on the TV. Change the PIN in Settings to unpair every phone.
- The parent PIN for kid profiles is kept on the box and never sent to the screen or to phones. Five wrong tries lock it for a minute.
- The TMDB key and PINs live in `~/.config/couch/config.json`, readable only by your user.
- What leaves the box, and only when you use it: where-to-watch searches go to api.themoviedb.org with your own TMDB key, and the posters load from image.tmdb.org. Cover art for Steam games that Steam hasn't saved on the PC loads from Steam's image server, and Epic and GOG art from the addresses Heroic saved. Checking for updates talks to GitHub. Streaming tiles open the service's own website, under its own terms and privacy policy. Nothing else is sent anywhere, and the author of Couch runs no server that receives anything.

## Not affiliated

Couch isn't affiliated with Valve, Steam, Epic, GOG, TMDB, JustWatch or any streaming service. Their names appear only to label your own apps.

## Licence

MIT. The UI bundles React and React DOM (MIT), Framer Motion (MIT), qrcode (MIT), and the Plus Jakarta Sans and JetBrains Mono fonts (SIL Open Font License 1.1) through Fontsource. The TMDB logo is used under TMDB's attribution rules. The games in the simulated box are invented for testing. Their art (`couchd/sim_assets/art`, made by `ui/scripts/make_art.mjs`) is built from 360° photos by [Poly Haven](https://polyhaven.com/license), released as CC0, with logos set in fonts under the SIL Open Font License 1.1 (Cinzel, Comfortaa, Bebas Neue, Playfair Display, Pacifico, Racing Sans One, IM Fell English SC, Orbitron, Fredoka, Lilita One, Black Ops One, Russo One, Bungee, Press Start 2P, Righteous, through Fontsource dev dependencies). The Playwright test tools are Apache-2.0 and axe-core is MPL-2.0; they are only used for testing.
