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
- A **layer over Steam, SteamOS or Bazzite**, not a new OS or kernel. Streaming quality is whatever each service allows in a Linux browser, which is often lower than on a TV's own apps.

## What's in it

| Piece | What it does |
|---|---|
| `couchd/` | A small server in Python 3, standard library only (SteamOS and Bazzite ship Python; nothing to `pip install`). |
| Library scanners | Steam games and play history, non-Steam shortcuts, Heroic (Epic, GOG), Lutris, Flatpak apps. Read-only. |
| Home screen | Continue, Favourites, Watch, Games, Music and Apps rows; a games grid filtered by store; per-profile favourites and recents. |
| Controller navigation | Arrow keys, TV remotes (which send arrow keys) and any gamepad through the browser's Gamepad API. A opens, B goes back, X favourites, Y searches, Start opens Settings. |
| Phone | `http://<box>:7788/remote`, paired with a 4-digit PIN shown on the TV. Gamepad (two sticks, ABXY, d-pad, bumpers, triggers), remote (d-pad, OK, Back, Home, volume), keyboard (type text into anything) and touchpad. The box sees a virtual Xbox 360-style pad through Linux `uinput`, so Steam Input and games recognise it. |
| Search | Fuzzy search across everything installed, plus where-to-watch from TMDB (data by JustWatch) for your country, with a "Watch on Netflix" button when that service is on the box. Needs a free TMDB key. |
| Streaming tiles | Netflix, YouTube (TV interface), Prime Video, Disney+, Max, Apple TV+, Paramount+, Hulu, Crunchyroll, Twitch, Plex, Spotify, YouTube Music. Each opens full screen in Chrome, Chromium, Edge, Brave or Firefox. |
| TV control | HDMI-CEC through `cec-ctl` (kernel CEC, e.g. the Steam Deck dock) or `cec-client` (libcec, e.g. Pulse-Eight USB adapters). The TV goes to standby when the box sleeps and wakes with it. |
| Power | Sleep, restart and shut down from the home screen. |
| Updates | `couch update` or Settings → Updates: a fast-forward `git pull` and a service restart. |
| Steam integration | `couch add-to-steam` adds Couch as a non-Steam game, so it opens from Gaming Mode. |

## Install

On SteamOS, Bazzite or any systemd Linux with Python 3.10+ and git:

```bash
curl -fsSL https://raw.githubusercontent.com/manavpurswani/gaming-os/main/install.sh | bash
```

Then open **Couch** from your Steam library (Gaming Mode), or run `couch-ui` on the desktop. Add `--autostart` to the installer to open Couch whenever the desktop session starts.

The installer asks for `sudo` once, for two system changes: a udev rule so your user can create virtual controllers (needed for the phone gamepad), and two small units that send HDMI-CEC standby and wake with the PC. **On SteamOS, set a password first with `passwd`.** Skip both with `--no-sudo`.

Check what works on your machine:

```bash
couch doctor
```

Remove it with `~/.local/share/couch/uninstall.sh`.

## Honest status

Couch 0.1 was written and tested on a development machine in demo mode. Everything below runs in its unit tests, but the hardware paths need a real box to confirm.

| Area | Status |
|---|---|
| Steam / shortcuts / Heroic / Lutris scanning | Unit-tested with fixture files that mirror the real formats |
| Home screen, search, settings, profiles, phone pairing | Tested in a browser against the demo server |
| Phone gamepad / keyboard / touchpad via uinput | Kernel structs and event encoding unit-tested; **needs testing on SteamOS/Bazzite** |
| HDMI-CEC | Commands unit-tested; **needs a CEC-capable box to confirm** (most desktop GPUs have no CEC) |
| Launching from inside Gaming Mode | Gamescope only shows windows that belong to a Steam app, so `couch-ui` starts a small launcher agent inside the "Couch" shortcut's process and couchd launches through it (`couchd/agent.py`). Unit-tested and checked end to end on a desktop; **needs confirming in Gaming Mode** |
| SteamOS updates | SteamOS 3.6+ resets `/etc` on update; the installer adds Couch's system files to `/etc/atomic-update.conf.d/couch.conf` so they're kept |
| Streaming quality | Limited by each service on Linux browsers (often 720p or 1080p), not something Couch can change |

Please open an issue with `couch doctor` output if anything misbehaves.

## Develop

```bash
python3 -m unittest discover -s tests                 # daemon tests, standard library only
python3 -m couchd sim                                  # a simulated box at http://127.0.0.1:7788 (see below)
cd ui && npm install && npm run dev                    # live UI against the simulated box
cd ui && npm run build                                 # writes the UI into couchd/web (committed, so boxes need no Node)
```

### The simulated box

`python3 -m couchd sim` builds a pretend living-room PC in a temporary folder and runs the real server against it: Steam (two library folders, play history, a Steam ROM Manager shortcut with grid art), Heroic, Lutris, RetroArch playlists and Flatpak apps, all with invented games and cover art. `steam`, `flatpak`, `systemctl`, `cec-ctl` and the rest are stand-ins that only write what they were asked to do into `calls.log`, and phone input goes to logging devices. It never touches your real home folder or system, and it listens on 127.0.0.1 only. Options: `--port`, `--dir`, `--fresh`.

## Privacy and security

- Everything runs on the box. No accounts, no telemetry.
- Phones on your network can only control the box after entering the PIN on the TV. Change the PIN in Settings to unpair every phone.
- The TMDB key and PIN live in `~/.config/couch/config.json`. Searches for where-to-watch go to api.themoviedb.org; nothing else leaves the box.

## Not affiliated

Couch isn't affiliated with Valve, Steam, Epic, GOG or any streaming service. Their names appear only to label your own apps.

## Licence

MIT
