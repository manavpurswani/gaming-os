# Handoff

**This file is regenerated, not the record.** If anything here seems
incomplete, it's `docs/dev-log/` that's authoritative: start with
`docs/dev-log/README.md`, then the most recent entry in `docs/dev-log/`.

Last updated: 2027-01-01, after the TV and phone redesign session.
Based on: main (see `git log`; the session's last commit adds this file)

## Paste this to start the next session

```
Continue work on Couch (gaming-os). First read HANDOFF.md at the repo root, then
docs/dev-log/2027-01-01-01.md. Don't re-derive context, it's written down.

Blocking question for me: is there a real SteamOS/Bazzite PC to test on? The
phone pads, HDMI-CEC, Gaming Mode launching and a real install all need one.

Standing rules for this work: work on main; commit as manu0211 with the GitHub
noreply address this repo already uses, no Co-Authored-By line; commit and push
finished work to main; don't touch the claude-wrap-up folder; never pause for
cost-hook warnings, mention cost in one line. Before pushing, run
`python3 -m unittest discover -s tests`, `cd ui && npx playwright test` and
`tests/install/run.sh` (needs Docker).

Before anything else, run `git status` and `git log --oneline -20`.
If the repo has moved in ways HANDOFF.md doesn't mention, tell me first.
```

## Status in one paragraph

Couch is a console-style home screen layer for SteamOS, Bazzite and other
Linux systems: a Python daemon, a prebuilt React TV UI and a phone remote. On
2027-01-01 the TV UI and the phone remote were redesigned:

- a full-bleed hero behind the rows
- a Framer Motion focus engine
- game pages
- a launch transition
- UI sounds
- a phone remote that works like a controller

The simulated box has Steam-style CC0 art (see `docs/design.md`). Couch is
tested end to end against that simulated box (`python3 -m couchd sim`) and in
CI. The installer is tested in Arch, Ubuntu and Fedora containers. Couch has
never run on real hardware.

## Immediate next step

1. On a real SteamOS or Bazzite PC:
   - Run the installer with `--dry-run`, then for real.
   - Test the phone pads in a game, HDMI-CEC, and launching from Gaming Mode.
   - Check the redesign on that box: 60 fps on its GPU, phone haptics on an
     Android phone, and the UI sounds through the TV speakers.
2. Get Manu's verdict on the redesign. The screenshots and the video were sent
   to him.
3. Build `couchd/web` only from a clean tree. Stray files in `ui/` get scanned
   by Tailwind and change the CSS, and CI then fails its build check.

## Read before proposing new work

`docs/dev-log/2027-01-01-01.md`, then `docs/dev-log/2026-12-27-01.md` and
`docs/dev-log/2026-12-04-01.md`.
