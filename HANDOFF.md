# Handoff

**This file is regenerated, not the record.** If anything here seems
incomplete, it's `docs/dev-log/` that's authoritative: start with
`docs/dev-log/README.md`, then the most recent entry in `docs/dev-log/`.

Last updated: 2026-12-27, after the simulated-box and testing session.
Based on: main (see `git log`; the session's last commit adds this file)

## Paste this to start the next session

```
Continue work on Couch (gaming-os). First read HANDOFF.md at the repo root, then
docs/dev-log/2026-12-27-01.md. Don't re-derive context, it's written down.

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

Console-style home screen layer for SteamOS/Bazzite/Linux: Python daemon plus a
prebuilt React TV UI and a phone remote. Tested end to end against a simulated
box (`python3 -m couchd sim`) and in CI; the installer is tested in Arch/Ubuntu
and Fedora containers. Never run on real hardware.

## Immediate next step

1. On a real SteamOS or Bazzite PC: run the installer with `--dry-run`, then for
   real; test the phone pads in a game, HDMI-CEC, and launching from Gaming Mode.
2. Manu's answer on keeping the TV user agent for youtube.com/tv.

## Read before proposing new work

`docs/dev-log/2026-12-27-01.md`, then `docs/dev-log/2026-12-04-01.md`.
