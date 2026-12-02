# Flow 1.4.0

Diagnostics export, `libtorrent` v2.1.3 runtime update, weak-swarm controlled
validation, bounded GStreamer probe concurrency, and import/storage reliability
fixes. Published from [`gnbk21/TorrServer-Flow`](https://github.com/gnbk21/TorrServer-Flow)
(forked from `YouROK/TorrServer`; standard assets retain the `libtorrent` engine
and `TorrServer-LT-*` filenames for updater compatibility, and earlier Flow PR
references `#20`–`#35` come from the archived `gnbk21/TorrServer-LT-Flow` repo).

## Highlights

- **Native `libtorrent` v2.1.3 upgrade (`87b77c039e98200e0e7625ddc5bdc55b44c7f2c1`)**:
  - Includes upstream queue-time arithmetic (`94bffc25272b6833108d601fc0d824c344c48bc3`),
    retiring `build/native-patches/94bffc25272b-queue-time.patch`.
  - Adapts `server/lt/lt_disk_io.cpp` for `v2.1.3`'s `disk_interface::new_torrent`
    change passing `std::shared_ptr<libtorrent::torrent_info>` as `owner` instead of
    `lt::aux::torrent` (using `info_hashes()` across v1, v2, and hybrid torrents).
  - Retains OpenSSL `3.5.9`: `openssl-3.5.10.tar.gz` and its checksum returned
    HTTP 404 on both GitHub Releases and `openssl-library.org` at build time
    (known `3.5.10` advisories noted for downstream awareness: `CVE-2026-95691`,
    `CVE-2026-95692`, `CVE-2026-107494`, `CVE-2026-124709`, `CVE-2026-84785`,
    `CVE-2026-88823`, `CVE-2026-107493`, `CVE-2026-107496`, `CVE-2026-84786`,
    `CVE-2026-121482`).
- **Diagnostics & Web UI (Section 5 + PR `#20`)**:
  - Opt-in redacted playback wait summary & downloadable `flow-playback-wait.json`
    export (`Flow.PlaybackWaitDiagnostics`, off by default), extended with relative
    `reconnect_timing` breakdown (`warm_reconnect_count`, `warm_reconnect_ttfb_ms`,
    `cached_delivery_ms`, `useful_peer_recovery_ms`, `fresh_piece_delivery_ms`,
    `recovered_via`) omitting URLs, tokens, paths, hashes, and peer/server IPs.
  - Supply-deficit `runway_seconds` estimate in Buffering Evidence (shown only
    for fresh `SUPPLY_DEFICIT` snapshots) with a direct **Prepare episode**
    link opening the target torrent/file on `#/torrents?prepare=<hash>&file=<idx>`.
  - Full translation parity across all 7 supported locales (`bg`, `en`, `fr`,
    `ro`, `ru`, `ua`, `zh`).
- **GStreamer & Import Security (PRs `#22`, `#23`)**:
  - Opt-in `Flow.MaxGStreamerProbes` bound for distinct concurrent GStreamer
    probe workers (`0` preserves unlimited default).
  - Opt-in `Flow.PublicTorrentImportsOnly` restriction for direct HTTP(S)
    `.torrent` URL imports, blocking non-public destinations when enabled.
- **Reliability & Compatibility (PRs `#29`–`#35`)**:
  - Bounded startup preparation directory cleanup and safe `jsondb` private-file
    replacement with `CloseDB()` / path-aware singleton reinitialization.
  - Safe null-record handling on viewed-state endpoints.
  - Improved libtorrent installer tag lookup, Base32 v1 info-hash compatibility,
    browser Range `HEAD`/`OPTIONS` preflight compatibility, and batched
    `recent` + `viewed` loading on hot paths.

## Controlled Benchmark Measurements (Windows x64 / `libtorrent` v2.1.3)

All loopback controlled-peer scenarios ran against `TorrServer-LT-windows-native-amd64.exe`
with zero failed bytes and zero new timeouts:

- **90 Mbps `--disk` sustained (`--cache-mb 64`)**: `healthy` (112.5 MB in
  9996.9 ms, `behind_schedule_ms: 0`, RSS 76.9 MiB) and `outages` (112.5 MB in
  9996.7 ms, `behind_schedule_ms: 0`, RSS 78.1 MiB) both passed with
  `native_failed_bytes: 0` and `native_redundant_bytes: 0`.
- **Cold-seek comparison (`diagnostic-seek` / `missing-seek`)**: `adaptive`
  achieved 2123.9 ms seek TTFB (1858.5 ms urgent seek, 12.9 ms warm return,
  65.94 MiB RSS) vs `legacy` 6227.4 ms seek TTFB (5287.7 ms urgent seek, 23.2 ms
  warm return, 85.29 MiB RSS); both profiles passed `missing-seek`.
- **Weak-swarm & recovery suite**: `healthy`, `ten-suppliers` (167.8 ms seek),
  `small-swarm` (273.7 ms seek), `multiple-rare` (128.6 ms seek),
  `warm-reconnect` (815.8 ms seek), `outage` (3194.2 ms seek), plus
  `discovery_harness`, `peerhint_harness`, and `preparation_harness` all passed.

## Disclosed Validation Limits

Physical Windows PC sleep/wake, live LAN Wi-Fi/cellular handover, Android
Lampa/Just Player subtitle/resume handoff, multi-hour real-device endurance,
and manual screen-reader checks were not executed for 1.4.0.
