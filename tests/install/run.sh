#!/usr/bin/env bash
# Tests install.sh and uninstall.sh in throwaway containers. Needs Docker; never touches this machine.
# Arch (closest to SteamOS) with git, where Arch images exist (x86_64), else Ubuntu;
# then Fedora (closest to Bazzite) without git, to test the plain-download path.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
case "$(docker info --format '{{.Architecture}}')" in
  x86_64 | amd64)
    docker run --rm -v "$ROOT:/src:ro" -e OS_ID=steamos -e WITH_GIT=1 archlinux:latest bash -c \
      'pacman -Sy --noconfirm --needed python git sudo procps-ng tar curl diffutils util-linux >/dev/null && bash /src/tests/install/inside.sh' ;;
  *)
    docker run --rm -v "$ROOT:/src:ro" -e OS_ID=steamos -e WITH_GIT=1 ubuntu:24.04 bash -c \
      'apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq python3 git sudo procps tar curl diffutils >/dev/null && bash /src/tests/install/inside.sh' ;;
esac
docker run --rm -v "$ROOT:/src:ro" -e OS_ID=bazzite -e WITH_GIT=0 fedora:latest bash -c \
  'dnf -y -q install python3 sudo procps-ng tar curl shadow-utils util-linux diffutils >/dev/null 2>&1 && ! command -v git && bash /src/tests/install/inside.sh'
