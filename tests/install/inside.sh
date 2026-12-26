#!/usr/bin/env bash
# shellcheck disable=SC2015,SC2086 # pass never fails; $ENV is meant to split into VAR=value words
# Runs inside a throwaway Linux container as root (see run.sh). Never run this on a real machine:
# it creates a user and replaces systemctl, loginctl, udevadm and modprobe with recorders.
set -euo pipefail
[ -f /.dockerenv ] || [ -n "${container:-}" ] || { echo "This only runs inside a container." >&2; exit 1; }

for t in diff su sudo pgrep tar python3; do command -v "$t" >/dev/null || { echo "missing $t" >&2; exit 1; }; done
WITH_GIT="${WITH_GIT:-1}"
OS_ID="${OS_ID:-steamos}"
pass() { printf 'ok   %s\n' "$*"; }
fail() { printf 'FAIL %s\n' "$*"; exit 1; }

# Recorders for the system tools a container doesn't really have.
for t in systemctl loginctl udevadm modprobe; do
  cat >/usr/local/bin/$t <<REC
#!/bin/sh
echo "$t \$*" >>/tmp/calls.log
if [ "$t" = loginctl ] && [ "\$1" = show-user ]; then echo no; fi
exit 0
REC
  chmod +x /usr/local/bin/$t
done
: >/tmp/calls.log
chmod 666 /tmp/calls.log
sed -i "s/^ID=.*/ID=$OS_ID/" /etc/os-release

useradd -m deck
echo 'deck ALL=(ALL) NOPASSWD: ALL' >/etc/sudoers.d/deck
H=/home/deck

# Couch's source as the installer would download it (working tree, so uncommitted changes count).
mkdir -p /tmp/repo
tar -C /src --exclude=./ui/node_modules --exclude=./.git --exclude=./ui/test-results -cf - . | tar -C /tmp/repo --no-same-owner -xf -
chown -R root:root /tmp/repo
tar -C /tmp -czf /tmp/couch.tar.gz --transform 's,^repo,gaming-os-main,' repo
if [ "$WITH_GIT" = 1 ]; then
  { git -C /tmp/repo init -q -b main && git -C /tmp/repo add -A && git -C /tmp/repo -c user.email=t@t -c user.name=t commit -qm test; } || fail "couldn't make the test repo"
  chmod -R a+rX /tmp/repo
  su deck -c "git config --global --add safe.directory '*'"
fi
chmod a+r /tmp/couch.tar.gz

# A Steam user with one non-Steam game already there, which must survive.
su deck -c "mkdir -p $H/.local/share/Steam/userdata/1234/config $H/.local/share/Steam/steamapps"
su deck -c "cd /tmp/repo && python3 -c \"
from couchd import vdf; from pathlib import Path
p = Path('$H/.local/share/Steam/userdata/1234/config/shortcuts.vdf')
p.write_bytes(vdf.binary_dumps({'shortcuts': {'0': {'AppName': 'My Emulator', 'Exe': '/usr/bin/emu'}}}))
\""
shortcuts() { su deck -c "cd /tmp/repo && python3 -c \"
from couchd import vdf; from pathlib import Path
d = vdf.binary_loads(Path('$H/.local/share/Steam/userdata/1234/config/shortcuts.vdf').read_bytes())
print(','.join(s['AppName'] for s in d['shortcuts'].values()))\""; }

ENV="COUCH_REPO=/tmp/repo COUCH_TARBALL=file:///tmp/couch.tar.gz"
as_deck() { su deck -c "cd $H && $ENV bash $*"; }
snapshot() { (find "$H" -path "$H/.cache" -prune -o -print; find /etc -name '*couch*') 2>/dev/null | grep -v '/\.gitconfig$' | sort; }
BEFORE="$(snapshot)"

# 1. Root is refused.
if env $ENV bash /tmp/repo/install.sh >/tmp/out 2>&1; then fail "installer ran as root"; fi
grep -q "not as root" /tmp/out || { cat /tmp/out; fail "no root message"; }
pass "refuses to run as root"

# 2. A download cut off halfway runs nothing.
head -c 3000 /tmp/repo/install.sh >/tmp/half.sh
as_deck /tmp/half.sh >/dev/null 2>&1 || true
[ "$(snapshot)" = "$BEFORE" ] && pass "a truncated download changes nothing" || fail "truncated download changed files"

# 3. Dry run changes nothing.
as_deck /tmp/repo/install.sh --dry-run >/tmp/out 2>&1 || { cat /tmp/out; fail "dry run failed"; }
[ "$(snapshot)" = "$BEFORE" ] && pass "--dry-run changes nothing" || { diff <(echo "$BEFORE") <(snapshot); fail "dry run changed files"; }
grep -q "would run: systemctl --user enable --now couchd.service" /tmp/out || fail "dry run missing the service step"
grep -q "would run: sudo systemctl enable --quiet couch-cec-sleep.service" /tmp/out || fail "dry run hid a sudo step"
grep -q $'\033' /tmp/out && fail "colour codes in a log"
pass "--dry-run lists every step, sudo ones too, without colour codes in logs"

# 4. Install.
as_deck /tmp/repo/install.sh >/tmp/out 2>&1 || { cat /tmp/out; fail "install failed"; }
for f in .local/share/couch/couchd/__main__.py .local/bin/couch .config/systemd/user/couchd.service .config/couch/installed.txt; do
  [ -e "$H/$f" ] || fail "missing ~/$f"
done
grep -q "WorkingDirectory=$H/.local/share/couch" "$H/.config/systemd/user/couchd.service" || fail "service file not filled in"
for f in /etc/udev/rules.d/60-couch-uinput.rules /etc/modules-load.d/couch-uinput.conf /etc/systemd/system/couch-cec-sleep.service /etc/systemd/system/couch-cec-wake.service; do
  [ -f "$f" ] || fail "missing $f"
done
if [ "$OS_ID" = steamos ]; then [ -f /etc/atomic-update.conf.d/couch.conf ] || fail "no SteamOS keep-list"; fi
grep -q "systemctl --user enable --now couchd.service" /tmp/calls.log || fail "service not enabled"
grep -q "loginctl enable-linger deck" /tmp/calls.log || fail "linger not enabled"
[ "$(shortcuts)" = "My Emulator,Couch" ] || fail "Steam shortcuts: $(shortcuts)"
pass "installs: files, system files, service, Steam entry ($(shortcuts))"
[ "$WITH_GIT" = 1 ] && { [ -d "$H/.local/share/couch/.git" ] || fail "not a git checkout"; }
[ "$WITH_GIT" = 0 ] && { [ ! -d "$H/.local/share/couch/.git" ] || fail "expected a plain download"; pass "installs without git from the archive"; }
FIRST="$(cat "$H/.config/couch/installed.txt")"
AFTER_FIRST="$(snapshot)"

# 5. Running it again changes nothing new.
as_deck /tmp/repo/install.sh >/tmp/out 2>&1 || { cat /tmp/out; fail "second install failed"; }
[ "$(cat "$H/.config/couch/installed.txt")" = "$FIRST" ] || { diff <(echo "$FIRST") "$H/.config/couch/installed.txt"; fail "manifest changed on rerun"; }
[ "$(shortcuts)" = "My Emulator,Couch" ] || fail "rerun duplicated the Steam entry: $(shortcuts)"
diff <(echo "$AFTER_FIRST") <(snapshot) | grep '^[<>]' | grep -v 'shortcuts.vdf.bak\|/\.config/couch/config.json\|/couch/\.git/' && fail "rerun changed the file list" || true
pass "running it again is a no-op"

# 6. Uninstall without a terminal keeps settings; with --yes removes everything it added.
as_deck /tmp/repo/../repo/uninstall.sh --dry-run >/tmp/out 2>&1
[ -e "$H/.local/bin/couch" ] || fail "uninstall --dry-run removed files"
as_deck "$H/.local/share/couch/uninstall.sh" --keep-settings >/tmp/out 2>&1 || { cat /tmp/out; fail "uninstall failed"; }
[ -d "$H/.config/couch" ] || fail "--keep-settings deleted settings"
[ ! -e "$H/.local/share/couch" ] || fail "program folder left behind"
as_deck /tmp/repo/install.sh --no-sudo >/tmp/out 2>&1 || { cat /tmp/out; fail "reinstall failed"; }
as_deck "$H/.local/share/couch/uninstall.sh" --yes >/tmp/out 2>&1 || { cat /tmp/out; fail "uninstall --yes failed"; }
[ "$(shortcuts)" = "My Emulator" ] || fail "Steam entry not removed: $(shortcuts)"
grep -q "loginctl disable-linger deck" /tmp/calls.log || fail "linger left on"
LEFT="$(diff <(echo "$BEFORE") <(snapshot) | grep '^[<>]' | grep -v 'shortcuts.vdf.bak' || true)"
[ -z "$LEFT" ] && pass "uninstall --yes puts the machine back as it was (Steam backup file aside)" || { echo "$LEFT"; fail "uninstall left changes"; }
echo "ALL PASSED ($OS_ID, git=$WITH_GIT)"
