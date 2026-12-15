#!/usr/bin/env bash
# Download + extract Boost and OpenSSL and clone libtorrent once, into _src/.
# Idempotent: re-runs are no-ops once the trees are present.

# shellcheck source=_common.sh
. "$(dirname "$0")/_common.sh"

# --- Boost -----------------------------------------------------------
BOOST_UND=$(echo "$BOOST_VERSION" | tr . _)
BOOST_DIR="$SRC_DIR/boost_${BOOST_UND}"
BOOST_TAR="$SRC_DIR/boost_${BOOST_UND}.tar.bz2"

if [[ ! -d "$BOOST_DIR" ]]; then
    if [[ ! -f "$BOOST_TAR" ]]; then
        log "downloading Boost ${BOOST_VERSION}"
        curl -fL --retry 3 -o "$BOOST_TAR" \
            "https://archives.boost.io/release/${BOOST_VERSION}/source/boost_${BOOST_UND}.tar.bz2"
    fi
    python3 - "$BOOST_TAR" "$BOOST_SHA256" <<'PY'
import hashlib
import sys
with open(sys.argv[1], 'rb') as source:
    if hashlib.file_digest(source, 'sha256').hexdigest() != sys.argv[2]:
        raise SystemExit('Boost source archive checksum mismatch')
PY
    log "extracting Boost"
    tar -xjf "$BOOST_TAR" -C "$SRC_DIR"
else
    log "Boost ${BOOST_VERSION} already in $BOOST_DIR"
fi

# --- OpenSSL ---------------------------------------------------------
# Static per-target OpenSSL for crypto=openssl + webtorrent (built by
# build_openssl in _deps.sh from this shared source tree).
SSL_DIR="$SRC_DIR/openssl-${OPENSSL_VERSION}"
SSL_TAR="$SRC_DIR/openssl-${OPENSSL_VERSION}.tar.gz"

if [[ ! -d "$SSL_DIR" ]]; then
    if [[ ! -f "$SSL_TAR" ]]; then
        log "downloading OpenSSL ${OPENSSL_VERSION}"
        curl -fL --retry 3 -o "$SSL_TAR" \
            "https://github.com/openssl/openssl/releases/download/openssl-${OPENSSL_VERSION}/openssl-${OPENSSL_VERSION}.tar.gz"
    fi
    python3 - "$SSL_TAR" "$OPENSSL_SHA256" <<'PY'
# FLOW_OPENSSL_SOURCE_CHECK
import hashlib
from pathlib import Path
import re
import sys

archive, expected = Path(sys.argv[1]), sys.argv[2]
if not re.fullmatch(r'[a-f0-9]{64}', expected):
    raise SystemExit('A reviewed OPENSSL_SHA256 is required for the selected source version')
with archive.open('rb') as source:
    actual = hashlib.file_digest(source, 'sha256').hexdigest()
if actual != expected:
    raise SystemExit('OpenSSL source archive checksum mismatch; refusing extraction')
# END_FLOW_OPENSSL_SOURCE_CHECK
PY
    log "extracting verified OpenSSL"
    tar -xzf "$SSL_TAR" -C "$SRC_DIR"
else
    log "OpenSSL ${OPENSSL_VERSION} already in $SSL_DIR"
fi

# --- libtorrent ------------------------------------------------------
# libtorrent vendors its deps (try_signal, libdatachannel, ...) as submodules
# under deps/; the b2 build needs them present, including libdatachannel's own
# nested submodules (usrsctp, libjuice, plog) for webtorrent. --shallow keeps
# the recursive clone from dragging in full histories.
LT_DIR="$SRC_DIR/libtorrent"
if [[ ! -d "$LT_DIR" ]]; then
    log "cloning libtorrent $LIBTORRENT_TAG"
    git clone --branch "$LIBTORRENT_TAG" --depth 1 --recurse-submodules \
        --shallow-submodules \
        https://github.com/arvidn/libtorrent.git "$LT_DIR"
else
    # An existing clone may sit on an older pin (LIBTORRENT_TAG was bumped):
    # verify HEAD matches the tag and switch if it doesn't, so a version bump
    # in _common.sh actually takes effect on cached/local trees.
    have=$(git -C "$LT_DIR" describe --tags --exact-match 2>/dev/null || echo none)
    if [[ "$have" == "$LIBTORRENT_TAG" ]]; then
        log "libtorrent already at $LIBTORRENT_TAG in $LT_DIR"
    else
        log "switching libtorrent $have -> $LIBTORRENT_TAG"
        git -C "$LT_DIR" fetch --depth 1 origin "refs/tags/$LIBTORRENT_TAG:refs/tags/$LIBTORRENT_TAG"
        git -C "$LT_DIR" checkout -f "$LIBTORRENT_TAG"
        git -C "$LT_DIR" submodule update --init --recursive --depth 1
    fi
fi
# Always make sure submodules are checked out (a bare clone won't have them).
[[ "$(git -C "$LT_DIR" rev-parse HEAD)" == "$LIBTORRENT_REV" ]] \
    || die "libtorrent revision does not match the reviewed pin $LIBTORRENT_REV"
# Check both try_signal and libdatachannel's NESTED submodules — a tree cloned
# before the 2.1 bump (or with non-recursive init) has the former but not the
# latter, and the webtorrent build needs usrsctp/libjuice/plog present.
if [[ ! -f "$LT_DIR/deps/try_signal/Jamfile" ]] \
    || { [[ -f "$LT_DIR/deps/libdatachannel/Jamfile" ]] \
         && [[ ! -f "$LT_DIR/deps/libdatachannel/deps/libjuice/CMakeLists.txt" ]]; }; then
    log "initialising libtorrent submodules"
    git -C "$LT_DIR" submodule update --init --recursive --depth 1
fi

log "sources ready in $SRC_DIR"
