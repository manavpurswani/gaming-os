#!/usr/bin/env bash
# Removes Couch: the service, the `couch` command, the Steam entry and the system files it added.
# Your games, Steam and settings in other apps are untouched.
#
#   ~/.local/share/couch/uninstall.sh              asks before deleting your Couch settings
#   ~/.local/share/couch/uninstall.sh --yes        also deletes the settings, no questions
#   ~/.local/share/couch/uninstall.sh --keep-settings   keeps ~/.config/couch for a later reinstall
#   ~/.local/share/couch/uninstall.sh --dry-run    shows what it would remove
set -u

DIR="${COUCH_DIR:-$HOME/.local/share/couch}"
CONF="$HOME/.config/couch"
MANIFEST="$CONF/installed.txt"
YES=0
KEEP=0
DRY=0

# Colour only on a terminal, so logs stay readable.
if [ -t 1 ]; then B=$'\033[1m' Y=$'\033[33m' N=$'\033[0m'; else B='' Y='' N=''; fi
say() { printf '%s==>%s %s\n' "$B" "$N" "$*"; }
warn() { printf '%s!!%s %s\n' "$Y" "$N" "$*"; }
run() {
  if [ "$DRY" = 1 ]; then printf '   would run: %s\n' "$*"; else "$@"; fi
}

is_couch_dir() { [ -f "$1/couchd/__main__.py" ] && [ -f "$1/system/couchd.service" ]; }

main() {
  for a in "$@"; do
    case "$a" in
      --yes | -y) YES=1 ;;
      --keep-settings) KEEP=1 ;;
      --dry-run) DRY=1 ;;
      -h | --help)
        echo "Removes Couch. Options: --yes (also delete settings), --keep-settings, --dry-run."
        exit 0
        ;;
      *)
        echo "Unknown option: $a (try --help)" >&2
        exit 1
        ;;
    esac
  done
  if [ "$(id -u)" = 0 ]; then
    echo "Run this as your normal user, not as root or with sudo. It asks for sudo itself if it needs it." >&2
    exit 1
  fi
  [ "$DRY" = 1 ] && say "Dry run: nothing will be changed."

  # What the installer recorded, plus the fixed places, in case the list is missing.
  local user_files=("$HOME/.config/systemd/user/couchd.service" "$HOME/.local/bin/couch" "$HOME/.config/autostart/couch.desktop")
  local system_files=(/etc/udev/rules.d/60-couch-uinput.rules /etc/modules-load.d/couch-uinput.conf /etc/systemd/system/couch-cec-sleep.service /etc/systemd/system/couch-cec-wake.service /etc/atomic-update.conf.d/couch.conf)
  local linger="" dirs=()
  if [ -f "$MANIFEST" ]; then
    while read -r kind path; do
      case "$kind" in
        user) [ "$path" != "$DIR" ] && user_files+=("$path") ;;
        system) case "$path" in /etc/*couch*) system_files+=("$path") ;; esac ;;
        linger) linger="$path" ;;
        dir) case "$path" in "$HOME"/*) dirs+=("$path") ;; esac ;;
      esac
    done <"$MANIFEST"
  fi

  say "Stopping the Couch server"
  run systemctl --user disable --now couchd.service 2>/dev/null

  # Steam rewrites its shortcut list when it quits, so it has to be closed for this.
  if is_couch_dir "$DIR"; then
    if pgrep -x steam >/dev/null 2>&1; then
      warn "Steam is running, so the Couch entry stays in Steam. Remove it there (Manage > Remove non-Steam game), or close Steam and run this again."
    else
      (cd "$DIR" && run python3 -m couchd remove-from-steam) || true
    fi
  fi

  say "Removing Couch's files from your home folder"
  local f
  for f in "${user_files[@]}"; do
    # Only Couch's own files: these all have couch in the name.
    case "$f" in *couch*) [ -e "$f" ] || [ -L "$f" ] && run rm -f "$f" ;; esac
  done
  run systemctl --user daemon-reload 2>/dev/null

  if [ "$linger" = enabled-by-couch ]; then
    run loginctl disable-linger "$USER" 2>/dev/null
  fi

  local present=()
  for f in "${system_files[@]}"; do [ -e "$f" ] && present+=("$f"); done
  if [ "${#present[@]}" -gt 0 ]; then
    say "Removing system files (needs sudo): ${present[*]}"
    # shellcheck disable=SC2024 # the redirect is meant for sudo's password prompt
    if [ "$DRY" = 1 ] || sudo -n true 2>/dev/null || { [ -r /dev/tty ] && sudo -v </dev/tty; }; then
      run sudo systemctl disable couch-cec-sleep.service couch-cec-wake.service 2>/dev/null
      run sudo rm -f "${present[@]}"
      run sudo systemctl daemon-reload
      run sudo udevadm control --reload-rules 2>/dev/null
    else
      warn "Couldn't get sudo. To finish, run: sudo rm -f ${present[*]}"
    fi
  fi

  # Settings and the program folder: ask, unless told.
  local wipe=0
  if [ "$YES" = 1 ]; then
    wipe=1
  elif [ "$KEEP" = 0 ] && [ -r /dev/tty ] && [ "$DRY" = 0 ]; then
    printf 'Also delete your Couch settings (%s)? [y/N] ' "$CONF"
    local ans=""
    read -r ans </dev/tty || ans=""
    case "$ans" in y | Y | yes) wipe=1 ;; esac
  fi
  if [ "$wipe" = 1 ]; then
    run rm -rf "$CONF"
  else
    # Keep only the list of folders Couch made, so a reinstall and a later uninstall still know.
    if [ -f "$MANIFEST" ] && [ "$DRY" = 0 ]; then
      grep '^dir ' "$MANIFEST" >"$MANIFEST.tmp" || true
      mv -f "$MANIFEST.tmp" "$MANIFEST"
    fi
    say "Kept your settings in $CONF (delete that folder to remove them)."
  fi
  if is_couch_dir "$DIR" && [ "$DIR" != "$HOME" ] && [ "$DIR" != / ]; then
    run rm -rf "$DIR"
  fi
  # Folders the installer made, deepest first, only if nothing else is in them now.
  if [ "${#dirs[@]}" -gt 0 ]; then
    local d
    while read -r d; do
      [ -d "$d" ] && run rmdir "$d" 2>/dev/null
    done < <(printf '%s\n' "${dirs[@]}" | awk '{ print length, $0 }' | sort -rn | cut -d' ' -f2-)
  fi
  say "Couch is uninstalled."
}

main "$@"
