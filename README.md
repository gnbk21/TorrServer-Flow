# TorrServer-Flow

> **Development preview** · [Flow 1.6.0 changes, device setup and upgrade guide](RELEASE_1_6_0_NOTES.md). Stable approval is pending. Keep personal state out of release packages.

TorrServer-Flow is a GitHub fork of [TorrServer](https://github.com/YouROK/TorrServer) that carries forward the [TorrServer-LT](https://github.com/trinity-aml/TorrServer-LT) `libtorrent` engine (`v2.1.3`), focused on reliable torrent streaming from a PC or home server to Android players (especially **Just Player** launched from **Lampa**) over a local network.

It preserves TorrServer's piece cache, settings format, and HTTP API while adding an embedded Material 3 web interface, adaptive streaming controls, episode preparation, playback diagnostics, and verified Windows/container packaging.

> **Current release — Flow 1.5.0 (`MatriX.152.Flow-v1.5.0`):** `libtorrent` v2.1.3 + static OpenSSL `3.5.10`, pooled `256 KiB` RAM slabs, batched CGo scheduling, alert-queue zombie eviction fix, multiplexed `/flow/events` SSE telemetry, embedded MKV/MP4 subtitles, optional `?remux=audio` FFmpeg AAC remuxing, 5 Flow MCP tools, and `MatriX.152` parity.
> [Latest release](https://github.com/gnbk21/TorrServer-Flow/releases/latest) · [1.5.0 release](https://github.com/gnbk21/TorrServer-Flow/releases/tag/MatriX.152.Flow-v1.5.0) · [Release notes](RELEASE_1_5_0_NOTES.md) · [Security policy](SECURITY.md) · [Documentation index](docs/README.md)

*Note: Standard binaries keep `TorrServer-LT-*` filenames so existing updaters stay compatible. The `Legacy` swarm profile stays default and experimental tuning stays opt-in.*

---

## Quick start

### Windows (recommended portable bundle)

1. Download **`TorrServer-Flow-windows-amd64-MatriX.152.Flow-v1.5.0.zip`** from the [Latest release](https://github.com/gnbk21/TorrServer-Flow/releases/latest) and extract it. (Standalone `TorrServer-LT-windows-amd64.exe` and the optional `-gst.exe` variant for GStreamer HLS transcoding are also published separately; direct playback uses the standard binary and needs no GStreamer install.)
2. Start the server with a dedicated port and state folder:

   ```powershell
   .\TorrServer-LT-windows-amd64.exe --port 8090 --path .\flow-data
   ```

3. Open `http://127.0.0.1:8090` on the PC. On your phone over the same private Wi-Fi/LAN, set `http://<PC-LAN-IP>:8090` in Lampa (or open **Connect phone** in the web UI for a LAN address picker and QR code), then play with Just Player. Allow the executable through Windows Firewall on **Private** networks if prompted.

Useful console and diagnostic flags:

```powershell
# Plain text status summary every 60s (5-3600s; 0 = startup summary only)
.\TorrServer-LT-windows-amd64.exe --console plain --console-interval 60

# Save UTC logs to disk instead of the console status panel, or check readiness
.\TorrServer-LT-windows-amd64.exe --logpath .\flow.log
.\TorrServer-LT-windows-amd64.exe --doctor --path .\flow-data --port 8090
```

Use **Settings → Advanced → Shut down** (or `/shutdown`) for a clean exit. Keep separate TorrServer instances on **different `--port` and `--path` directories**—never share a `config.db` concurrently.

### Managed Windows installation, updates & service

The Windows ZIP includes `Install-Flow.ps1`, `Update-Flow.ps1`, `FlowTray.ps1`, and optional `FlowNetworkGuard-windows-amd64.exe` ([Windows interface guard](WINDOWS_INTERFACE_GUARD.md)):

```powershell
# Managed installation (add -AsService from an elevated prompt for NT SERVICE\TorrServer-Flow)
.\Install-Flow.ps1 -Channel stable -InstallDirectory C:\Flow\bin -StateDirectory C:\Flow\state -RequireAttestation

# Idle-only update with SHA-256 check, optional GitHub provenance check, and automatic rollback
.\Update-Flow.ps1 -InstallDirectory C:\Flow\bin -Channel stable -RequireAttestation
```

Details on service SID permissions, `-Credential` with `--httpauth`, rollback recovery, and manual attestation (`gh attestation verify <file> --repo gnbk21/TorrServer-Flow`) live in [DISTRIBUTION.md](DISTRIBUTION.md).

### Docker & other platforms

Multi-arch container images (`linux/amd64`, `linux/arm64`, `linux/arm/v7`) are published from the same CI-built and verified binaries (no separate unpatched builder image):

```bash
docker pull ghcr.io/gnbk21/torrserver-flow:latest
```

Linux, macOS (Intel and Apple Silicon), and Android binaries are published alongside `SHA256SUMS`, `BUILDINFO.json`, a CycloneDX SBOM (`SBOM.cdx.json`), and third-party dependency notices in each GitHub release. See [DISTRIBUTION.md](DISTRIBUTION.md).

---

## Security & network deployment

TorrServer-Flow listens on all interfaces by default and should run on a **trusted private LAN or VPN** (do not expose it directly to the public Internet):

- **Restrict listening interfaces:** Pass `--ip 127.0.0.1 --ip <PC-LAN-IP>` (or use `-ListenAddress` in `Install-Flow.ps1`) and keep loopback available for health/update checks.
- **Management vs. playback boundaries:** `--httpauth` (`accs.db`) protects management routes, while inherited playback endpoints can still serve a torrent if its hash is already known. Browser management enforces hostname and **Management origins** checks (add trusted external web origins such as hosted Lampa explicitly). Enable `Flow.PublicTorrentImportsOnly` in settings if you want `.torrent` URL imports restricted to public destinations.
- **HTTPS listener modes:** HTTP is default; add `--ssl` (default HTTPS port `8091`) with either a managed self-signed cert or your own PEM files under **Settings → Security → HTTPS certificates**:

| Startup flags | Behavior |
| --- | --- |
| `--ssl` | Enables both HTTP and HTTPS listeners. |
| `--ssl --force-https` | Redirects HTTP requests to HTTPS. |
| `--ssl --force-https --http-media` | Redirects management UI/API to HTTPS while allowing HTTP media `GET`/`HEAD` for player compatibility. |
| `--ssl --https-only` | Exposes only the HTTPS listener (no HTTP fallback). |

See [SECURITY.md](SECURITY.md) and [SECURITY_HARDENING.md](SECURITY_HARDENING.md) for deployment limits and hardening details.

---

## Key capabilities

### Modern embedded web interface

- **Playback dashboard:** Real-time Server-Sent Events (`GET /flow/events`) telemetry for cache, throughput, active piece, peer reachability, and buffer graphs, plus one-click Smart TV / Lampa / VLC pairing instructions.
- **Library, subtitles, audio remux & preparation:** Paginated library (50 cards/page), RuTracker/Jackett/Torznab search (including custom Torznab categories), **Prepare episode**, sidecar + embedded MKV/MP4 WebVTT subtitle extraction, optional lossless-video FFmpeg audio-AAC remuxing (`?remux=audio` for browser/TV AC3/EAC3/DTS playback), shared Recent history, 5 Flow MCP tools (`/mcp`), and 7 UI locales (`bg`, `en`, `fr`, `ro`, `ru`, `ua`, `zh`).
- **Portable backups:** Export/import settings and library entries without leaking credentials, private tracker URLs, keys, or local paths; importing requires preview confirmation and creates a local recovery snapshot first.

### Streaming engine & swarm profiles

Built on pinned **`libtorrent` v2.1.3**, **Boost 1.85.0**, static **OpenSSL 3.5.10**, and **Go 1.27.4**, with Flow's cache-refetch extension, native priority restoration after deadline removal, a lazy bounded 1 MiB HTTP read buffer, and brief warm-session data retention when a mobile player reconnects.

Select a profile under **Settings → Flow → Swarm profile** (profile changes require an engine restart or **Apply when idle**):

| Profile | Behavior |
| --- | --- |
| **Legacy (default)** | Preserves TorrServer-LT's existing libtorrent tuning (250 conn/s, 100-peer connect boost, shorter peer/piece timeouts). |
| **Adaptive Streaming** | Adds dynamic VBR demand headroom, bounded supply-deficit reserve (up to 30s history), and bootstrap deadline extension (up to 300s) when Flow adaptive read-ahead is active. |
| **Conservative** | Uses native `libtorrent` defaults for connection/timeout tuning while keeping Flow lifecycle safeguards. |
| **Balanced** | 50 conn/s and 50-peer connect boost on top of Conservative. |
| **Aggressive streaming** | 100 conn/s and 80-peer connect boost on top of Conservative. |
| **Custom** | Overrides individual positive swarm/timeout limits (`0` keeps `libtorrent` default). |

Additional opt-in high-bitrate and weak-swarm experiments (`Flow.CapacityAwareRequests`, `Flow.AdaptiveUrgentHorizon`, `Flow.ContainerBurstHints`, frontier recovery, adaptive peer request credit, rate-aware deadlines, and scarce-piece hints) default **off**. See [HIGH_BITRATE_GUIDE.md](HIGH_BITRATE_GUIDE.md) and [docs/development/SPARSE_STREAMING.md](docs/development/SPARSE_STREAMING.md).

### Weak swarms, preparation & metadata recovery

- **Prepare episode:** Pre-downloads a selected file into the piece store under a separate disk reservation (4 GiB default) with persistent pause/resume across restarts.
- **Verified HTTP mirrors:** Adds native `Range`-based web-seed fallback requiring matching piece hashes (local mirrors require explicit approval).
- **DHT state & public peer hints:** Reuses useful DHT routing state across restarts (`flow-dht.bin`, <= 1 MiB, enabled by default when DHT is active); optional short-lived public peer hints stay off by default.
- **Magnet metadata recovery:** Optional public cache fallback (`Torrage`/`iTorrents` by v1 info-hash after 15s stall; disabled by default). See [METADATA_RECOVERY.md](METADATA_RECOVERY.md).

### Diagnostics & monitoring

- **API & live drawer:** `GET /flow/status/<hash>` and `GET /flow/network` expose structured startup, piece-wait, and reachability state alongside the torrent **Diagnostics drawer** (**Buffering evidence** estimates runway on supply deficits and provides a quick **Prepare episode** shortcut).
- **Redacted exports:** Optional `flow-history.jsonl` rotating logs (<= 4 MiB, 3 archives, URLs/hashes/IPs excluded) and **Flow 1.4.0**'s opt-in `Flow.PlaybackWaitDiagnostics` `flow-playback-wait.json` export with relative `reconnect_timing` breakdowns.
- **Prometheus metrics:** Optional `GET /metrics` endpoint following existing HTTP auth settings. See [DIAGNOSTICS.md](DIAGNOSTICS.md) and [FLOW.md](FLOW.md).

---

## Validation & known limits

Automated CI validates Go/C++ unit suites, React/TypeScript checks and Playwright browser tests, CycloneDX SBOM and reproducible packaging, CodeQL/govulncheck scans, Linux/Windows service lifecycle checks, and controlled loopback streaming benchmarks (including 90/120 Mbps sustained `--disk`/`--ram` and weak-swarm suites).

Real-device Android (`Lampa` / `Just Player`) playback matrices, physical PC sleep/wake or live Wi-Fi/cellular handovers, multi-hour real-hardware endurance runs, and manual screen-reader checks are **not** automated in CI and remain disclosed limits in [RELEASE_1_5_0_NOTES.md](RELEASE_1_5_0_NOTES.md), [RELEASE_ACCEPTANCE.json](RELEASE_ACCEPTANCE.json), and [STATUS.md](STATUS.md).

---

## Development

- **Web frontend (`web/`):** Requires Node `26.13.0` ([.node-version](.node-version)) and Yarn 1.22:

  ```powershell
  cd web
  yarn install --frozen-lockfile
  yarn dev        # proxies API calls to FLOW_DEV_SERVER (default http://127.0.0.1:8090)
  yarn typecheck
  yarn lint
  yarn test
  yarn build      # then run `go run gen_web.go` from the repo root to embed assets
  ```

- **Native & Go server:** Uses Go `1.27.4` ([server/go.mod](server/go.mod)) with CGo against pinned native `Boost`/`OpenSSL`/`libtorrent` trees ([build/_common.sh](build/_common.sh)). A plain `go build` without those C++ static libraries will not link; see [build/README.md](build/README.md) (including the Windows MSYS2 UCRT64 setup) and [CI_PIPELINE.md](CI_PIPELINE.md).
- **Branch model:** `develop` is the default integration branch; `master` receives stable releases (`MatriX.152.Flow-v*`).

---

## License & credits

Retains the upstream [GPL-3.0 license](LICENSE). Credits and upstream lineage:
- [YouROK/TorrServer](https://github.com/YouROK/TorrServer) — original TorrServer project and Go server/cache architecture.
- [trinity-aml/TorrServer-LT](https://github.com/trinity-aml/TorrServer-LT) — `libtorrent` C++/CGo engine integration and LT runtime lineage.
