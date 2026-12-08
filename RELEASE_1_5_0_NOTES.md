# Flow 1.5.0

Native C++20/CGo scheduling optimizations, pooled RAM cache slabs, alert-queue resilience under high-bitrate outage bursts, multiplexed SSE telemetry, embedded subtitle extraction, optional zero-video-copy audio remuxing, Flow scheduler presets, MCP tools, and `MatriX.152` upstream baseline parity. Published from [`gnbk21/TorrServer-Flow`](https://github.com/gnbk21/TorrServer-Flow) (forked from `YouROK/TorrServer`; standard assets retain the `libtorrent` engine and `TorrServer-LT-*` filenames for updater compatibility).

## Highlights

- **Upstream `MatriX.152` parity & security hardening (`PR #3`)**:
  - Upgrades static OpenSSL to **`3.5.10`** alongside `libtorrent` **`v2.1.3`**, Boost `1.85.0`, and Go `1.27.4`, resolving the `3.5.9` advisories disclosed in Flow `1.4.0`.
  - Sets `//go:debug multipathtcp=0` to mitigate Go Multipath TCP exposure (`CVE-2026-98432`).
  - Replaces monolithic RAM piece slices with a pooled `256 KiB` `MemPiece` page allocator (`memPagePool` + `Piece.CacheBytes()`), bounding partial-piece heap allocation against the configured cache budget.
  - Isolates GStreamer tasks per viewer `sid` with VAAPI hardware encoders and HEVC HDR caps stabilization, adds per-indexer custom Torznab categories, hardens `FlowRelease.ps1` + Linux/macOS installers against unauthenticated GitHub API rate limits, and removes legacy `web-legacy/`.
- **Native C++20/CGo streaming engine & cache resilience (`PR #4`)**:
  - Batches piece deadline updates (`SetPieceDeadlines`, `ResetPieceDeadlines`) and coalesces native un-have rebuilds/peer-interest updates into a single pass (`WeDontHaveBatch`).
  - Adds a mutex-guarded `256 × 16 KiB` (`4 MiB` cap) native read buffer freelist in `server/lt/lt_disk_io.cpp`.
  - Raises default `alert_queue_size` to `10000`, skips unused high-frequency `block_downloading_alert` / `block_finished_alert` / `block_uploaded_alert` chatter in `lt_shim.cpp` prior to JSON marshaling, surfaces `piece_finished_dropped` on `alerts_dropped_alert`, and reconciles missed piece completions via `ReconcileCompletedPieces` and `evictPass()`, preventing permanent partial-piece accumulation under `180 Mbps` outage-recovery bursts.
  - Adds one-click Flow scheduler presets (`Conservative`, `Adaptive`, `High-Bitrate 4K`) with backward-compatible `Legacy` defaults.
- **Real-time telemetry, media playback & integrations (`PR #4`)**:
  - Multiplexed Server-Sent Events stream (`GET /flow/events`) coalescing tray, network, and torrent telemetry every second with automatic React Query polling backoff and non-blocking async Windows `FlowTray.ps1` (`Copy LAN / Lampa URL`, dynamic badge icon, update check).
  - Passive, resident-only embedded Matroska EBML / MP4 subtitle discovery and on-demand WebVTT extraction (`ffprobe`/`ffmpeg`), plus optional zero-video-copy FFmpeg audio-to-AAC remuxing (`?remux=audio`) for browser and Smart TV compatibility.
  - Five Flow MCP tools (`flow_diagnostics`, `flow_prepare_episode`, `flow_network_health`, `flow_set_swarm_profile`, `flow_list_subtitles`), Smart TV / Lampa / VLC pairing instructions, keyboard `:focus-visible` outlines across all 7 UI locales (`bg`, `en`, `fr`, `ro`, `ru`, `ua`, `zh`), and lazy schema loading.

## Windows Upgrade Note (`148` → `152`)

Flow `1.5.0` advances the reviewed upstream baseline prefix in release tags from `148` (`MatriX.148.Flow-v*`) to `152` (`MatriX.152.Flow-v*`). Current `FlowRelease.ps1` / `Update-Flow.ps1` helpers recognize `145`, `148`, and `152`. Previously installed `1.2.0`–`1.4.0` Windows update helpers accept only `145`/`148` prefixes, so extract or install the `1.5.0` Windows ZIP scripts once to cross into `152` while keeping your existing `--path` state directory untouched.

## Disclosed Validation Limits

Physical Android (`Lampa` / `Just Player`) playback matrices, physical Windows PC sleep/wake cycles, live ISP Wi-Fi/cellular handovers, multi-hour real-hardware endurance runs, and manual screen-reader checks were not executed for `1.5.0`.
