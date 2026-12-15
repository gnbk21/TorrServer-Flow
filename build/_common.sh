# shellcheck shell=bash
# Common bits sourced by every build/<target>.sh script.
#
# Layout:
#   _src/    — third-party source trees (Boost, libtorrent)
#   _deps/   — per-target cross-built install trees
#   _out/    — final TorrServer-LT-<target> binaries
#
# Versions are pinned here so all targets stay consistent.

set -euo pipefail

# --- pinned versions -------------------------------------------------
BOOST_VERSION=${BOOST_VERSION:-1.93.0}
BOOST_SHA256=${BOOST_SHA256:-f398a9271c363c7a6bb51f57734db9226dd8a89be2bad6792ba906c9e5b0febb}
LIBTORRENT_TAG=${LIBTORRENT_TAG:-v2.1.3}
LIBTORRENT_REV=${LIBTORRENT_REV:-87b77c039e98200e0e7625ddc5bdc55b44c7f2c1}
# Static OpenSSL per target: required by webtorrent=on (DTLS + wss:// trackers)
# and gives libtorrent https tracker/web-seed support (crypto=openssl).
# 3.5 is the LTS branch (EOL 2030-04).
OPENSSL_VERSION=${OPENSSL_VERSION:-3.5.10}
OPENSSL_SHA256=${OPENSSL_SHA256:-809c73022dfbda5dc7c6c6908cb838d59cbbace61c02f4e6b5cbf0b3c456ca03}
# First number must stay >= 132: the Android client gates its settings UI on the
# leading digit run (>131 shows PreloadCache, hides the legacy PreloadBuffer).
TS_VERSION=${TS_VERSION:-MatriX.148.Flow-dev}

# --- paths -----------------------------------------------------------
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC_DIR="$ROOT/_src"
DEPS_ROOT="$ROOT/_deps"
OUT_DIR="$ROOT/_out"

mkdir -p "$SRC_DIR" "$DEPS_ROOT" "$OUT_DIR"

# --- helpers ---------------------------------------------------------
log() { printf '\033[1;36m[%s]\033[0m %s\n' "$(basename "${0:-build}")" "$*"; }
die() { printf '\033[1;31m[fatal]\033[0m %s\n' "$*" >&2; exit 1; }

# nproc fallback for systems where it isn't on PATH
JOBS=${JOBS:-$(getconf _NPROCESSORS_ONLN 2>/dev/null || echo 2)}
