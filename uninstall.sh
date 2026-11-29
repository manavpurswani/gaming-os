#!/usr/bin/env bash
# Removes Couch. Your games, Steam and settings in other apps are untouched.
# The "Couch" entry in Steam stays until you remove it from Steam (Manage > Remove non-Steam game).
set -u
DIR="${COUCH_DIR:-$HOME/.local/share/couch}"
systemctl --user disable --now couchd.service 2>/dev/null
rm -f "$HOME/.config/systemd/user/couchd.service" "$HOME/.local/bin/couch" "$HOME/.config/autostart/couch.desktop"
systemctl --user daemon-reload
if [ -f /etc/udev/rules.d/60-couch-uinput.rules ] || [ -f /etc/systemd/system/couch-cec-sleep.service ]; then
  echo "Removing system files (needs sudo)…"
  sudo systemctl disable couch-cec-sleep.service couch-cec-wake.service 2>/dev/null
  sudo rm -f /etc/udev/rules.d/60-couch-uinput.rules /etc/modules-load.d/couch-uinput.conf /etc/systemd/system/couch-cec-sleep.service /etc/systemd/system/couch-cec-wake.service /etc/atomic-update.conf.d/couch.conf
  sudo systemctl daemon-reload
fi
echo "Couch's settings are in ~/.config/couch and the program in $DIR."
echo "Delete them too? [y/N]"
read -r ans
if [ "${ans:-n}" = "y" ]; then
  rm -rf "$HOME/.config/couch" "$DIR"
fi
echo "Couch is uninstalled."
