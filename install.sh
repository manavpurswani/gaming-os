#!/usr/bin/env bash
# Couch installer: turns a SteamOS, Bazzite or other systemd Linux PC into a console-style box.
#
#   curl -fsSL https://raw.githubusercontent.com/manavpurswani/gaming-os/main/install.sh | bash
#
# Read it first if you like: add --dry-run to see every step without changing anything.
#
#   curl -fsSL https://raw.githubusercontent.com/manavpurswani/gaming-os/main/install.sh | bash -s -- --dry-run
#
# What it does (nothing outside your home folder without asking for sudo first):
#   1. Puts Couch in ~/.local/share/couch (a git checkout, or a plain download if git is missing)
#   2. Starts the Couch server as a systemd *user* service on port 7788
#   3. Adds a `couch` command to ~/.local/bin
#   4. Adds "Couch" to Steam as a non-Steam game, for Gaming Mode
#   5. With sudo: lets your user create virtual controllers (/dev/uinput) for the phone
#      controller, and turns the TV off/on with the PC over HDMI-CEC
#
# Running it again updates Couch and changes nothing else. Every file it creates is listed
# in ~/.config/couch/installed.txt, and uninstall.sh removes exactly those.
#
# Options: --no-sudo     skip step 5
#          --autostart   open Couch when the desktop session starts
#          --dry-run     print what would happen and change nothing
set -euo pipefail

REPO_SLUG="manavpurswani/gaming-os"
REPO_URL="${COUCH_REPO:-https://github.com/$REPO_SLUG}"
TARBALL_URL="${COUCH_TARBALL:-https://codeload.github.com/$REPO_SLUG/tar.gz/refs/heads/main}"
DIR="${COUCH_DIR:-$HOME/.local/share/couch}"
CONF="$HOME/.config/couch"
MANIFEST="$CONF/installed.txt"
NO_SUDO=0
AUTOSTART=0
DRY=0

# Colour only on a terminal, so logs stay readable.
if [ -t 1 ]; then B=$'\033[1m' Y=$'\033[33m' R=$'\033[31m' N=$'\033[0m'; else B='' Y='' R='' N=''; fi
say() { printf '%s==>%s %s\n' "$B" "$N" "$*"; }
warn() { printf '%s!!%s %s\n' "$Y" "$N" "$*"; }
die() {
  printf '%sxx%s %s\n' "$R" "$N" "$*" >&2
  exit 1
}

# Every change goes through one of these, so --dry-run can show it instead.
run() {
  if [ "$DRY" = 1 ]; then printf '   would run: %s\n' "$*"; else "$@"; fi
}
# Write stdin to a file in your home folder, all at once.
put() {
  if [ "$DRY" = 1 ]; then
    printf '   would write: %s\n' "$1"
    cat >/dev/null
    return
  fi
  mkdir -p "$(dirname "$1")"
  cat >"$1.couch-tmp" && mv -f "$1.couch-tmp" "$1"
}
# Write stdin to a system file with sudo.
sudo_put() {
  if [ "$DRY" = 1 ]; then
    printf '   would write (sudo): %s\n' "$1"
    cat >/dev/null
    return
  fi
  sudo mkdir -p "$(dirname "$1")"
  sudo tee "$1" >/dev/null
}
# Remember what was created, so uninstall can remove exactly that.
NEW_MANIFEST=""
record() { NEW_MANIFEST="${NEW_MANIFEST}$1 $2"$'\n'; }

# Make folders, remembering the ones that weren't there, so uninstall can take those away too.
mkd() {
  local d p
  for d in "$@"; do
    p="$d"
    while [ "$p" != "$HOME" ] && [ "$p" != / ] && [ ! -d "$p" ]; do
      record dir "$p"
      p="$(dirname "$p")"
    done
    run mkdir -p "$d"
  done
}

# Fill in the install folder in a template from system/.
fill() { sed "s#@DIR@#$DIR#g" "$DIR/system/$1"; }

is_couch_dir() { [ -f "$1/couchd/__main__.py" ] && [ -f "$1/system/couchd.service" ]; }

get_code() {
  if [ -d "$DIR/.git" ]; then
    command -v git >/dev/null || die "$DIR is a git checkout but git isn't installed. Install git, or move that folder away and run this again."
    say "Updating Couch in $DIR"
    if [ -n "$(git -C "$DIR" status --porcelain --untracked-files=no 2>/dev/null)" ]; then
      die "$DIR has local changes. Commit or undo them (git -C $DIR status), then run this again."
    fi
    run git -C "$DIR" pull --ff-only --quiet origin main || die "Couldn't update from $REPO_URL. Check the internet connection and try again."
    return
  fi
  if [ -e "$DIR" ] && ! is_couch_dir "$DIR"; then
    if [ -n "$(ls -A "$DIR" 2>/dev/null)" ]; then
      die "$DIR already exists and isn't Couch. Move it away or pick another folder with COUCH_DIR=/some/path."
    fi
  fi
  if command -v git >/dev/null && [ ! -e "$DIR" ]; then
    say "Downloading Couch into $DIR"
    mkd "$(dirname "$DIR")"
    run git clone --quiet --depth 50 "$REPO_URL" "$DIR" || die "Couldn't download from $REPO_URL. Check the internet connection and try again."
    return
  fi
  # No git (or an earlier download without it): fetch the current source as an archive.
  command -v curl >/dev/null || command -v wget >/dev/null || die "Install git or curl, then run this again."
  command -v tar >/dev/null || die "tar is required."
  say "Downloading Couch into $DIR (without git; run this installer again to update)"
  if [ "$DRY" = 1 ]; then
    printf '   would download: %s\n' "$TARBALL_URL"
    return
  fi
  local tmp
  tmp="$(mktemp -d "${TMPDIR:-/tmp}/couch.XXXXXX")"
  # shellcheck disable=SC2064 # expand $tmp now, it's local
  trap "rm -rf '$tmp'" EXIT
  mkdir "$tmp/src"
  if command -v curl >/dev/null; then
    curl -fsSL "$TARBALL_URL" -o "$tmp/couch.tar.gz" || die "Couldn't download $TARBALL_URL."
  else
    wget -qO "$tmp/couch.tar.gz" "$TARBALL_URL" || die "Couldn't download $TARBALL_URL."
  fi
  tar -xzf "$tmp/couch.tar.gz" -C "$tmp/src" --strip-components=1 --no-same-owner || die "The download was damaged. Try again."
  is_couch_dir "$tmp/src" || die "The download doesn't look like Couch. Nothing was changed."
  mkd "$(dirname "$DIR")"
  if [ -e "$DIR" ]; then
    mv "$DIR" "$tmp/old"
  fi
  mv "$tmp/src" "$DIR"
}

linger_on() { [ "$(loginctl show-user "$USER" --property=Linger --value 2>/dev/null || true)" = yes ]; }

main() {
  for a in "$@"; do
    case "$a" in
      --no-sudo) NO_SUDO=1 ;;
      --autostart) AUTOSTART=1 ;;
      --dry-run) DRY=1 ;;
      -h | --help)
        echo "Couch installer. Options: --no-sudo (skip the system steps), --autostart (open Couch with the desktop), --dry-run (show the steps, change nothing)."
        exit 0
        ;;
      *) die "Unknown option: $a (try --help)" ;;
    esac
  done

  [ "$(uname -s)" = "Linux" ] || die "Couch runs on Linux (SteamOS, Bazzite, Fedora, Arch, Ubuntu…)."
  [ "$(id -u)" != 0 ] || die "Run this as your normal user, not as root or with sudo. It asks for sudo itself, only for the steps that need it."
  [ -n "${HOME:-}" ] && [ -d "$HOME" ] || die "HOME isn't set to a folder."
  USER="${USER:-$(id -un)}"
  command -v systemctl >/dev/null || die "systemd is required."
  command -v python3 >/dev/null || die "python3 is required (SteamOS and Bazzite include it)."
  python3 -c 'import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)' || die "Python 3.10 or newer is required."
  # The folder goes into service and launcher files, so keep it to plain characters.
  case "$DIR" in
    /*) ;;
    *) die "COUCH_DIR must be a full path, like /home/you/couch." ;;
  esac
  [[ "$DIR" =~ ^[A-Za-z0-9._/+-]+$ ]] || die "The install folder can only use letters, numbers and . _ - + / (it's $DIR). Set COUCH_DIR to another folder."
  [ "$DIR" != "$HOME" ] && [ "$DIR" != / ] || die "COUCH_DIR can't be your home folder or /."

  local os prior_linger=""
  # shellcheck disable=SC1091 # the machine's own file, read at run time
  os="$(. /etc/os-release 2>/dev/null && echo "${ID:-linux}" || echo linux)"
  if [ "$DRY" = 1 ]; then say "Dry run: nothing will be changed."; fi
  say "Installing Couch on ${os} into ${DIR}"
  # Keep what an earlier run found out about things that were already on before Couch.
  if [ -f "$MANIFEST" ]; then prior_linger="$(grep -m1 '^linger ' "$MANIFEST" || true)"; fi

  get_code
  if [ "$DRY" = 0 ] && ! is_couch_dir "$DIR"; then
    die "The download in $DIR doesn't look like Couch. Delete that folder and try again."
  fi
  record user "$DIR"

  # The home screen is prebuilt into couchd/web, so no Node.js is needed on the box.
  [ "$DRY" = 1 ] || [ -f "$DIR/couchd/web/index.html" ] || warn "The UI build is missing from this download; the server will say so."

  mkd "$HOME/.local/bin" "$HOME/.config/systemd/user" "$CONF"
  run ln -sfn "$DIR/bin/couch" "$HOME/.local/bin/couch"
  record user "$HOME/.local/bin/couch"
  run chmod +x "$DIR/bin/couch" "$DIR/bin/couch-ui"

  if [ "$DRY" = 1 ]; then put "$HOME/.config/systemd/user/couchd.service" </dev/null; else fill couchd.service | put "$HOME/.config/systemd/user/couchd.service"; fi
  record user "$HOME/.config/systemd/user/couchd.service"
  run systemctl --user daemon-reload || die "Couldn't reach your systemd user session. Run this in a terminal on the PC (Konsole in Desktop Mode) or over ssh as your own user."
  run systemctl --user enable --now couchd.service
  run systemctl --user restart couchd.service

  # Keep it running when nobody is logged in to a desktop (Gaming Mode counts as logged in).
  if linger_on; then
    if [ "$prior_linger" = "linger enabled-by-couch" ]; then record linger enabled-by-couch; else record linger already-on; fi
  else
    run loginctl enable-linger "$USER" 2>/dev/null && record linger enabled-by-couch || true
  fi

  if [ "$AUTOSTART" = 1 ]; then
    mkd "$HOME/.config/autostart"
    if [ "$DRY" = 1 ]; then put "$HOME/.config/autostart/couch.desktop" </dev/null; else fill couch.desktop | put "$HOME/.config/autostart/couch.desktop"; fi
    say "Couch will open when your desktop session starts."
  fi
  if [ -f "$HOME/.config/autostart/couch.desktop" ] || [ "$AUTOSTART" = 1 ]; then
    record user "$HOME/.config/autostart/couch.desktop"
  fi

  if [ "$NO_SUDO" = 0 ]; then
    # stdin is the pipe under `curl | bash`, so ask for the password on the terminal itself.
    # shellcheck disable=SC2024 # the redirect is meant for sudo's password prompt
    if [ "$DRY" = 1 ] || sudo -n true 2>/dev/null || { [ -r /dev/tty ] && sudo -v </dev/tty; }; then
      say "Allowing the phone controller to create virtual gamepads (uinput)"
      if [ "$DRY" = 1 ]; then sudo_put /etc/udev/rules.d/60-couch-uinput.rules </dev/null; else sudo_put /etc/udev/rules.d/60-couch-uinput.rules <"$DIR/system/60-couch-uinput.rules"; fi
      echo uinput | sudo_put /etc/modules-load.d/couch-uinput.conf
      record system /etc/udev/rules.d/60-couch-uinput.rules
      record system /etc/modules-load.d/couch-uinput.conf
      run sudo modprobe uinput || true
      { run sudo udevadm control --reload-rules && run sudo udevadm trigger --name-match=uinput; } || true
      say "Turning the TV off and on with the PC (HDMI-CEC, where supported)"
      for unit in couch-cec-sleep.service couch-cec-wake.service; do
        if [ "$DRY" = 1 ]; then sudo_put "/etc/systemd/system/$unit" </dev/null; else fill "$unit" | sudo_put "/etc/systemd/system/$unit"; fi
        record system "/etc/systemd/system/$unit"
      done
      run sudo systemctl daemon-reload
      run sudo systemctl enable --quiet couch-cec-sleep.service couch-cec-wake.service || true
      if [ "$os" = steamos ]; then
        # SteamOS 3.6+ throws away /etc changes on every update unless they're on its keep-list.
        say "Keeping these system files across SteamOS updates"
        sudo_put /etc/atomic-update.conf.d/couch.conf <<'KEEP'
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
        record system /etc/atomic-update.conf.d/couch.conf
      fi
      run systemctl --user restart couchd.service
    else
      warn "Skipped the sudo steps. On SteamOS, set a password first with: passwd"
      warn "Without them the phone controller only logs input, and the TV won't follow the PC's power."
    fi
  fi
  # Keep what a previous run put there (system files even if this run skipped sudo, and folders).
  if [ -f "$MANIFEST" ]; then
    while read -r kind path; do
      if [ "$kind" = system ] && [ -e "$path" ]; then record system "$path"; fi
      if [ "$kind" = dir ] && [ -d "$path" ]; then record dir "$path"; fi
    done <"$MANIFEST"
  fi

  if pgrep -x steam >/dev/null 2>&1; then
    warn "Steam is running, so Couch wasn't added to it. Close Steam and run: couch add-to-steam"
  else
    run "$DIR/bin/couch" add-to-steam || true
  fi
  record steam-shortcut Couch

  printf '%s' "$NEW_MANIFEST" | sort -u | put "$MANIFEST"

  if [ "$DRY" = 1 ]; then
    say "Dry run finished. Run without --dry-run to install."
    return
  fi
  sleep 1
  echo
  "$DIR/bin/couch" doctor || true
  echo
  say "Done. Open Couch from Steam (Gaming Mode) or run: couch-ui"
  say "On your phone, open the address above and enter the PIN shown on the TV."
  say "To remove it later: $DIR/uninstall.sh"
}

# Called on the last line, so a download that stops halfway runs nothing at all.
main "$@"
