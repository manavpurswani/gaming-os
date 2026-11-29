#!/usr/bin/env bash
# Couch installer: turns a SteamOS, Bazzite or other systemd Linux PC into a console-style box.
#
#   curl -fsSL https://raw.githubusercontent.com/manavpurswani/gaming-os/main/install.sh | bash
#
# What it does (nothing outside your home folder without asking for sudo first):
#   1. Puts Couch in ~/.local/share/couch (a git checkout, so `couch update` works)
#   2. Starts the Couch server as a systemd *user* service on port 7788
#   3. Adds a `couch` command to ~/.local/bin
#   4. Adds "Couch" to Steam as a non-Steam game, for Gaming Mode
#   5. With sudo: lets your user create virtual controllers (/dev/uinput) for the phone
#      controller, and turns the TV off/on with the PC over HDMI-CEC
#
# Options: --no-sudo  skip step 5    --autostart  open Couch when the desktop session starts
set -euo pipefail

REPO_URL="${COUCH_REPO:-https://github.com/manavpurswani/gaming-os}"
DIR="${COUCH_DIR:-$HOME/.local/share/couch}"
NO_SUDO=0
AUTOSTART=0
for a in "$@"; do
  case "$a" in
    --no-sudo) NO_SUDO=1 ;;
    --autostart) AUTOSTART=1 ;;
  esac
done

say() { printf '\033[1m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[33m!!\033[0m %s\n' "$*"; }
die() { printf '\033[31mxx\033[0m %s\n' "$*" >&2; exit 1; }

[ "$(uname -s)" = "Linux" ] || die "Couch runs on Linux (SteamOS, Bazzite, Fedora, Arch, Ubuntu…)."
command -v systemctl >/dev/null || die "systemd is required."
command -v python3 >/dev/null || die "python3 is required (SteamOS and Bazzite include it)."
python3 -c 'import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)' || die "Python 3.10 or newer is required."
command -v git >/dev/null || die "git is required."

OS="$(. /etc/os-release 2>/dev/null; echo "${ID:-linux}")"
say "Installing Couch on ${OS} into ${DIR}"

if [ -d "$DIR/.git" ]; then
  git -C "$DIR" pull --ff-only --quiet origin main
else
  git clone --quiet --depth 50 "$REPO_URL" "$DIR"
fi

# The home screen is prebuilt into couchd/web, so no Node.js is needed on the box.
[ -f "$DIR/couchd/web/index.html" ] || warn "The UI build is missing from this checkout; the server will say so."

mkdir -p "$HOME/.local/bin" "$HOME/.config/systemd/user"
ln -sf "$DIR/bin/couch" "$HOME/.local/bin/couch"
chmod +x "$DIR/bin/couch" "$DIR/bin/couch-ui"

sed "s#@DIR@#$DIR#g" "$DIR/system/couchd.service" > "$HOME/.config/systemd/user/couchd.service"
systemctl --user daemon-reload
systemctl --user enable --now couchd.service
# Keep it running when nobody is logged in to a desktop (Gaming Mode counts as logged in).
loginctl enable-linger "$USER" 2>/dev/null || true

if [ "$AUTOSTART" = 1 ]; then
  mkdir -p "$HOME/.config/autostart"
  sed "s#@DIR@#$DIR#g" "$DIR/system/couch.desktop" > "$HOME/.config/autostart/couch.desktop"
  say "Couch will open when your desktop session starts."
fi

if [ "$NO_SUDO" = 0 ]; then
  # stdin is the pipe under `curl | bash`, so ask for the password on the terminal itself.
  if sudo -n true 2>/dev/null || { [ -r /dev/tty ] && sudo -v </dev/tty; }; then
    say "Allowing the phone controller to create virtual gamepads (uinput)"
    sudo install -m 0644 "$DIR/system/60-couch-uinput.rules" /etc/udev/rules.d/60-couch-uinput.rules
    echo uinput | sudo tee /etc/modules-load.d/couch-uinput.conf >/dev/null
    sudo modprobe uinput || true
    sudo udevadm control --reload-rules && sudo udevadm trigger --name-match=uinput || true
    say "Turning the TV off and on with the PC (HDMI-CEC, where supported)"
    for unit in couch-cec-sleep.service couch-cec-wake.service; do
      sed "s#@DIR@#$DIR#g" "$DIR/system/$unit" | sudo tee "/etc/systemd/system/$unit" >/dev/null
    done
    sudo systemctl daemon-reload
    sudo systemctl enable couch-cec-sleep.service couch-cec-wake.service >/dev/null 2>&1 || true
    if [ "$OS" = steamos ]; then
      # SteamOS 3.6+ throws away /etc changes on every update unless they're on its keep-list.
      say "Keeping these system files across SteamOS updates"
      sudo mkdir -p /etc/atomic-update.conf.d
      sudo tee /etc/atomic-update.conf.d/couch.conf >/dev/null <<'KEEP'
/etc/udev/rules.d/60-couch-uinput.rules
/etc/modules-load.d/couch-uinput.conf
/etc/systemd/system/couch-cec-sleep.service
/etc/systemd/system/couch-cec-wake.service
/etc/systemd/system/sleep.target.wants/couch-cec-sleep.service
/etc/systemd/system/suspend.target.wants/couch-cec-wake.service
/etc/systemd/system/hibernate.target.wants/couch-cec-wake.service
/etc/systemd/system/hybrid-sleep.target.wants/couch-cec-wake.service
/etc/systemd/system/suspend-then-hibernate.target.wants/couch-cec-wake.service
/etc/atomic-update.conf.d/couch.conf
KEEP
    fi
    systemctl --user restart couchd.service
  else
    warn "Skipped the sudo steps. On SteamOS, set a password first with: passwd"
    warn "Without them the phone controller only logs input, and the TV won't follow the PC's power."
  fi
fi

if pgrep -x steam >/dev/null 2>&1; then
  warn "Steam is running, so Couch wasn't added to it. Close Steam and run: couch add-to-steam"
else
  "$DIR/bin/couch" add-to-steam || true
fi

sleep 1
echo
"$DIR/bin/couch" doctor || true
echo
say "Done. Open Couch from Steam (Gaming Mode) or run: couch-ui"
say "On your phone, open the address above and enter the PIN shown on the TV."
