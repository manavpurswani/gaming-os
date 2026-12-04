# Handoff

**This file is regenerated, not the record.** If anything here seems
incomplete, it's `docs/dev-log/` that's authoritative — start with
`docs/dev-log/README.md`, then the most recent entry in `docs/dev-log/`.

Last updated: 2026-12-04, after building and reviewing Couch.
Based on: main@724effd

## Paste this to start the next session

```
Continue work on Couch (gaming-os). First read HANDOFF.md at the repo root, then
docs/dev-log/2026-12-04-01.md — don't re-derive context, it's already
written down.

Blocking question for me: is there a real SteamOS/Bazzite PC to test on? Nothing else should ship before that.

Standing rules for this work: work on main; commit as manu0211 with the GitHub
noreply address this repo already uses, no Co-Authored-By line; commit and push
finished work to main; don't touch the claude-wrap-up folder; never pause for
cost-hook warnings, mention cost in one line.

Push policy: the wrap-up commit was made locally and not pushed; push it with
the next change.

Before anything else, run `git status` and `git log --oneline 724effd..HEAD`.
If the repo has moved in ways HANDOFF.md doesn't mention, tell me first.

Then: 1. Ask me whether a test PC is available. 2. If so, a full install and hardware test on it.
```

## Status in one paragraph

Console-style home screen layer for SteamOS/Bazzite/Linux: Python daemon plus a prebuilt React TV UI. Reviewed and hardened, never run on real hardware.

## Immediate next step

1. Ask me whether a test PC is available. 2. If so, a full install and hardware test on it.

## Read before proposing new work

`docs/dev-log/2026-12-04-01.md` — don't re-derive context from
scratch; read it first.
