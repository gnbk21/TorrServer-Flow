# TorrServer-Flow

TorrServer-Flow is a GitHub fork of [TorrServer](https://github.com/YouROK/TorrServer) carrying forward the [TorrServer-LT](https://github.com/trinity-aml/TorrServer-LT) libtorrent engine, focused on streaming torrents from a Windows PC to an Android player over a local network. Its primary use case is direct playback in Just Player, including playback launched through Lampa. It keeps the libtorrent engine, existing media cache and HTTP API, and adds a modern embedded web interface.

> **Flow 1.4.0:** Playback-wait diagnostics export, `libtorrent` v2.1.3 upgrade, weak-swarm controlled benchmarks, bounded GStreamer probing, and import/storage reliability fixes. [Downloads](https://github.com/gnbk21/TorrServer-Flow/releases/tag/MatriX.148.Flow-v1.4.0), [notes](RELEASE_1_4_0_NOTES.md). Legacy remains the default; streaming experiments remain opt-in.

Check the [security policy](SECURITY.md) and release notes for the update status of
your installed build. The [documentation index](docs/README.md) links to
historical plans, release measurements and upstream evaluations.

## Run on Windows

Flow preserves original media quality and existing settings. Subtitles require
explicit selection; Prometheus and conversion are disabled by default. See the
[acceptance ledger and field-testing limits](docs/development/FLOW_13.md) and
[API and privacy details](FLOW.md#flow-13-additions).

1. Open [Flow 1.4.0](https://github.com/gnbk21/TorrServer-Flow/releases/tag/MatriX.148.Flow-v1.4.0) (or [Latest release](https://github.com/gnbk21/TorrServer-Flow/releases/latest)), download **`TorrServer-Flow-windows-amd64-MatriX.148.Flow-v1.4.0.zip`**, and extract it. This contains the modern interface, tray and managed install/update scripts. The standard Windows executable is also available separately.
2. In PowerShell, run the standard executable from the extracted folder, using a separate data directory for Flow:

   ```powershell
   .\TorrServer-LT-windows-amd64.exe --port 8090 --path .\flow-data
   ```

3. On the PC, open <http://127.0.0.1:8090>. On a phone on the same local network, use `http://<PC-LAN-IP>:8090` as the TorrServer address in your client (for example, Lampa), then play with Just Player. Allow the server through Windows Firewall on private networks if prompted.

Keep Flow and another TorrServer instance on **different ports and data directories**. Do not start them concurrently against the same `config.db`. The server listens on all interfaces by default. Keep it on a trusted private LAN or VPN. HTTP authentication (`--httpauth`, with an `accs.db` account file) protects management endpoints, but inherited playback routes can serve an existing torrent without credentials when its hash is known. Do not expose it directly to the Internet.

To limit listening to interfaces you use, pass `--ip 127.0.0.1 --ip <PC-LAN-IP>`.
Reserve the LAN address in your router if you use a fixed listener. Keep the
Windows Firewall rule scoped to the Private profile and local subnet. Basic
authentication travels unencrypted over HTTP. Use HTTPS for management where
clients can trust the certificate, and use the HTTP media option only on a
trusted network when an external player requires it.

Browser management always enforces the hostname and allowed-origin checks.
Use Management origins, authentication and playback-token controls to configure
access. The old `Flow.SecurityProfile` field is deprecated and retained only for
configuration/API compatibility; its compatible/restricted value changes no
origin enforcement and is no longer an editable web setting.

The artifact also contains a `-gst` executable for optional GStreamer HLS transcoding. Direct playback uses the standard executable and does not require GStreamer. The `-gst` variant needs GStreamer installed separately at runtime.

## Console display

The standard executable prints a grouped startup summary with web/LAN connection
addresses, state directory, cache budget, Flow/swarm settings and startup timing.
Logs have local timestamps and severity labels. Compatible terminals use subtle
colors; redirected output and `NO_COLOR` stay plain. Periodic status shows uptime,
engine/address/tracker state, active stream requests, cache data, process RSS,
Go heap and goroutines. State changes are sampled every five seconds; otherwise
the default heartbeat is 30 seconds. Cache/memory totals are collected only when
a status report is due. Cache data counts ordinary cache extents in the selected
RAM/disk store; retained preparation pieces have a separate disk reservation.
These totals are not process memory or a measure of playable buffer.
The web Dashboard provides detailed throughput and buffer
graphs. LAN candidates can include VPN adapters; tracker waiting does not prove
an Internet outage, especially when no torrent is active.

```powershell
.\TorrServer-LT-windows-amd64.exe --console plain --console-interval 60
```

Use `--console-interval 0` to disable status reports while keeping the startup
summary, or `--console off` for legacy log presentation. Intervals are 5–3600
seconds. Services and `--logpath` retain their existing UTC file logs without
the console summary or heartbeat. `--version` and `--doctor` remain machine
readable. For a clean shutdown, use **Settings → Advanced → Shut down** in the
web interface. The console does not accept interactive commands.
See the [console verification record](docs/history/CONSOLE_AUDIT.md) for the exact native
source, executable identity and compatibility checks.

For a saved session log, add `--logpath .\flow.log` to your usual launch command.
This writes UTC file logs instead of the console panel. Console output alone is
not retained after exit. See [startup delay findings and improvements](docs/history/PERFORMANCE_AUDIT.md)
for the peer-retention fix, controlled measurements and diagnostic guidance.

## What Flow adds

- **Adaptive startup:** schedules a bounded head buffer and the container index/tail; an optional `ffprobe` result can refine the startup target without blocking playback indefinitely.
- **Adaptive read-ahead:** sizes the forward cache window from media bitrate and observed playback, within the configured cache budget. It can be disabled independently of other Flow features.
- **Warm mobile sessions:** briefly protects data around the last playhead after a player disconnects, so a quick reconnect can resume from cached pieces.
- **Seek and Range diagnostics:** tracks startup, buffering, piece waits, seek recovery, and HTTP Range timing. A torrent card opens live diagnostics; detailed Range traces are opt-in. [Diagnostic history and analysis](DIAGNOSTICS.md) explains retained startup/delivery evidence and its limits.
- **Windows background operation:** includes a restricted service account and a separate tray companion. See [Flow development notes](FLOW.md) for service and tray commands.

Flow also provides rolling 60-second health metrics, smoother adaptive
windows, bounded per-file probe reuse, process/cache memory observations,
redacted support downloads, portable backup/import, a startup doctor and an
idle-only Windows updater with integrity checks and rollback. Advanced settings
contain maintenance tools; importing settings requires preview/confirmation and
retains local credentials. The library renders 50 cards per page while searching
all entries. See [distribution guidance](DISTRIBUTION.md) and
[measurements](docs/history/MEASUREMENTS.md) for usage and verification limits.

Library exports retain JSON, magnet and compact-link
formats while excluding credentials, private trackers, posters and custom client
data. Private torrents still need their original tracker configuration. v2
torrents and older servers use magnets in compact-link exports. Full local
metadata remains available through the existing API; export does not alter it.

Flow settings are in the web interface's **Flow** tab and under `BitTorr.Flow` in `settings.json`. Flow is enabled by default. Flow 1.1 applies safe runtime changes immediately and offers **Apply when idle** for changes requiring an engine restart. `GET /flow/status/<torrent-hash>` exposes per-torrent diagnostics; `/flow/network` reports network readiness. Both follow the server's HTTP authentication setting. See [FLOW.md](FLOW.md) for defaults, endpoint behavior, and the comparison procedure.

## Adaptive reliability

Flow 1.1.6 also provides opt-in **frontier recovery** and **adaptive peer
request credit**, plus connection/startup and block-service diagnostics. These
refine the existing parallel torrent scheduler; Legacy remains the default and
both experiments remain off. See [behavior, limits and short comparison tests](docs/development/PARALLEL_STREAMING_IMPLEMENTATION.md).

Flow 1.1 includes verified useful-delivery rates, confidence and
buffer risk; shared active/warm RAM budgets; preparation scheduling; Windows
network notifications and recovery; configuration revisions, idle application
and last-known-good recovery. Settings shows unsaved, saved and effective values.
Optional origin/rate policies, expiring file links and torrent interface binding
are available without changing compatibility defaults. Interface binding is not
a verified VPN kill switch; OS DNS and physical disconnect tests remain separate.
See [the reliability guide](docs/development/ADAPTIVE_RELIABILITY.md) for settings, behavior,
compatibility limits and test commands, and [the checklist](docs/history/ADAPTIVE_RELIABILITY_CHECKLIST.md)
for verification and remaining device gates.

## Weak swarms and episode preparation

Flow 1.1 includes:

- **Availability diagnostics** distinguish metadata, discovery, connection,
  choke, missing connected-peer pieces, throughput and local cache waits.
  Samples are bounded and cached; unavailable or stale data is labelled unknown.
- **Prepare episode**, in **Files / Play**, retains the selected file in the
  existing piece store. Progress counts verified bytes; full-file readiness
  supports arbitrary seeks. The default disk quota is 4 GiB, separate from the
  evicting cache. Pause or cancel keeps progress; Remove releases it after readers
  close. Jobs survive server restarts and temporary source absence.
- **HTTP mirrors**, in the same dialog, use native Range requests, torrent
  hashes and peer fallback. A mirror must supply identical bytes. Imported URLs
  cannot access private destinations; a local mirror needs explicit approval.
  Torrents with mirrors wait for piece verification before serving their bytes.
- **Peer reachability** shows actual BitTorrent TCP/UDP ports, mapping results
  and incoming connections. New settings use port 51413; existing explicit port
  choices, including automatic port `0`, remain supported. HTTP port 8090 is separate.
- **Remember useful public peers** is optional and disabled by default. It keeps
  bounded private local hints for ten minutes and ignores them after network
  changes. Private torrents never restore those hints.
- **Rate-aware deadline experiment** is disabled by default after repeated
  tests showed mixed seek results. It uses piece size and qualified consumption
  estimates; the existing graded deadline ramp remains the default.
- **Scarce-piece scheduling experiment** is disabled by default. It advances a
  small amount of existing forward work using qualified, fresh evidence.

The native dependency is pinned to libtorrent v2.1.2 plus the reviewed queue-time
arithmetic fix. Delivery variation/outage feedback retains existing buffer
budgets and independent reader reconciliation. **Legacy
remains the default profile.** These changes cannot obtain bytes absent from all
accessible sources. Diagnostics distinguish a useful-supply deficit from local
request/cache delays; different encodes cannot share pieces.

All of this works without a paid provider or account. See the [sparse streaming
guide](docs/development/SPARSE_STREAMING.md) for settings, storage, privacy, endpoints and verification
limits, and the [implementation ledger](docs/history/SPARSE_IMPLEMENTATION.md) for evidence.

### Buffering diagnostics and bounded recovery

Detailed diagnostics distinguish verified delivery from media demand and show
the current blocking piece, requested/missing blocks, and verification waits.
They describe the server's read position, not the player's internal buffer.
Measured deficits increase Adaptive's reserve within the existing startup,
read-ahead, cache and wait limits; healthy or unknown supply keeps the normal
startup floor. Extra startup insurance admits only whole pieces whose estimated
download cost fits ten seconds, and waits at most ten more seconds once the
normal media target and required head/index are verified. Diagnostics report
when that extra reserve is limited; playback read-ahead continues afterwards.
Startup supply qualification accounts for expected piece completion intervals,
so ordinary verification gaps between large pieces do not immediately inflate
the preload target.

With **Adaptive peer requests** enabled, fresh per-peer service measurements
select a request horizon of 250–6000 ms, with paced changes and local/remote
request-capacity limits. Urgent scheduling uses a two-to-six-second measured
allowance. Stable long-delay peers can take bounded growth probes, and an
underfilled queue can use its calculated request credit even when its estimated
drain time is higher. Stale measurements restore the normal allowance.
**Frontier recovery** evaluates late blocks separately,
so one request with uncertain timing does not exclude the entire piece. Existing
duplicate-request budgets and cancellation safeguards remain in force. The
diagnostics show aggregate request budgets and recovery exclusion reasons without
peer identities. These controls remain opt-in; no profile is automatically
selected, and a sustained supply deficit can still exhaust any finite buffer.

## Swarm profiles

Select a profile in **Settings → Flow → Swarm profile**. `connection_speed` is outgoing connection attempts per second; `torrent_connect_boost` is the number of peers tried when a torrent is added. These are tuning choices, not measured speed rankings.

Flow 1.1.4 keeps bootstrap demand separate from later prebuffering
and preserves the original head/index deadline order. In **Adaptive**, verified
bootstrap data plus continuing useful progress can renew the ordinary 120-second
startup wait in 30-second steps, capped at 300 seconds. This retains the required
index, verification and buffer gates; other profiles keep the 120-second wait.
Diagnostics expose sampled suppliers and request queues for missing startup
pieces. See [startup-fix verification](docs/history/STARTUP_FIX_VERIFICATION.md) for controlled
comparisons and limits; these improvements are included in stable 1.1.4.

| Profile | What it does |
| --- | --- |
| **Legacy (default)** | Keeps TorrServer-LT's existing streaming-oriented libtorrent tuning, including 250 connection attempts/second, a 100-peer connect boost, and shorter peer/piece timeouts. Use it as the compatibility baseline. |
| **Adaptive Streaming (experimental)** | Uses Legacy's native peer settings and the existing full deadline ramp. With Flow adaptive read-ahead enabled, sustained HTTP progress can add a bounded VBR demand margin above credible media metadata, and recent qualified delivery shortfalls retain additional bounded reserve for up to 30 seconds. Partial slowdowns count as well as complete outages. Uses the same cache and user limits; does not automatically switch profiles. Not proven better than Legacy. |
| **Conservative** | Removes those inherited swarm overrides and uses libtorrent defaults for them. Use it to compare with less modified swarm behavior. |
| **Balanced** | Starts from Conservative, then sets 50 connection attempts/second and a 50-peer connect boost. A moderate connection ramp to evaluate. |
| **Aggressive streaming** | Starts from Conservative, then sets 100 connection attempts/second and an 80-peer connect boost. It ramps up faster than Balanced, but less than Legacy on these two settings; it is not proven faster overall. |
| **Custom** | Starts from Conservative and applies only positive values entered for connection speed, connect boost, peer connect timeout, piece timeout, request queue time, and minimum reconnect time. `0` leaves that field at libtorrent's default. Use it for controlled experiments. |

All profiles retain your cache, proxy, upload, and active-torrent settings.
Flow 1.1 also preserves healthy peers while a
lazy/warm torrent has no requested pieces; Conservative uses libtorrent defaults
for swarm tuning with these shared streaming lifecycle controls. Startup preload
sets piece priorities without pausing and disconnecting the swarm. Applying a
profile requires an engine restart and interrupts active streams; **Apply when
idle** defers that restart. Keep **Legacy**
unless testing shows another profile works better for your network and torrents.

The experimental **Adaptive Streaming** profile implements the reserve-aware
candidate described in [the investigation](docs/history/STREAMING_PROFILE_RESEARCH.md).
Initial comparisons rejected narrower deadline sets and global priority
restoration as defaults, so the full streaming ramp remains. Neither full episode
preparation nor a paid provider is required. Flow 1.1 includes this profile;
broader real-phone and public-swarm comparisons remain pending.

Flow 1.1 includes bounded asynchronous storage I/O, verified-contiguous
buffer and urgent-request-age diagnostics, a phone/LAN transfer check, and three
independent opt-in experiments: peer-capacity limits, a demand-sized urgent
horizon and resident MKV/MP4 burst hints. An optional separate Flow Player build
tests a memory-aware phone buffer. All preserve the original media quality;
the experiments default off. See the [high bitrate guide](HIGH_BITRATE_GUIDE.md)
for behavior, limits, testing and rollback.

The server also restores priorities after removing native deadlines:
libtorrent otherwise demotes those pieces, which can leave abandoned work
downloading or reduce preload priorities. Diagnostics show bounded urgent block
states, receiving progress and effective native priorities; finished blocks can
still await verification. Snapshot age and actual outstanding request age are
separate measurements; unknown request age is shown as unavailable.
Sequential high bitrate consumption now qualifies without probe metadata:
the old sample-size guard could understate demand above roughly 64 Mbps. Seek
and idle transitions reset stale rate confidence. These fixes also apply to
Legacy; they do not require selecting the experimental profile.

The LT 1.1.10 maintenance fixes are included: managed
HTTPS keys receive restricted permissions, user certificates are preserved,
invalid or partial HTTPS configuration fails before listeners open, poster
checks preserve existing artwork on temporary failures, and Linux can discover
Entware CA roots. Optional browser HLS re-encodes unsupported AAC profiles.
Flow retains its newer Go and libtorrent versions. See
[verification and streaming comparisons](docs/history/UPSTREAM_STREAMING_VERIFICATION.md).

## HTTPS and external players

HTTP remains the default. Start with `--ssl` for HTTPS (port 8091 by default).
**Settings → Security → HTTPS certificates** shows identity, validity and SANs;
you can download only the public certificate, upload a matching PEM pair, select
server paths, reuse a self-signed identity, or explicitly regenerate it. Changes
use settings revision checks and take effect on new handshakes within five
seconds. Managed keys receive restricted permissions; user certificates are
never silently replaced. Invalid explicit HTTPS configuration fails startup.

| Startup flags | Behavior |
| --- | --- |
| `--ssl` | HTTP and HTTPS listeners. |
| `--ssl --force-https` | HTTP redirects to HTTPS. |
| `--ssl --force-https --http-media` | Management redirects to HTTPS; media GET/HEAD can use HTTP for player compatibility. |
| `--ssl --https-only` | Only the public HTTPS listener; no HTTP compatibility fallback. |

A self-signed certificate must be trusted separately on each device. When the
page uses Flow's managed self-signed identity and HTTP media is available,
external-player links and playlists use the HTTP media origin; in-page playback
keeps HTTPS. HTTP media is unencrypted. A user certificate or HTTPS-only mode
keeps external links on HTTPS. Upload private keys over HTTPS; path selection is
preferable for certificates maintained by certbot/acme.sh. Renewal files are
picked up automatically. Port/mode changes require a restart.

Flow 1.1 also adds a lazy, bounded 1 MiB HTTP transport buffer. Scheduling still
tracks bytes delivered to the client, not bytes prefetched into that buffer;
Range/seek/cancellation semantics and the single native piece cache are retained.
This reduces source-read calls, not a guarantee of higher torrent throughput.
The optional `-gst` build includes LT's one-frame cue tolerance and a bounded
cold-source warmup/retry with shared-probe cancellation. Direct Just Player
streaming remains the primary path and does not require GStreamer.

## Lampa and RuTracker search

For RuTracker results in Lampa, configure a parser that indexes RuTracker.
See the [free local Jackett setup](LAMPA_RUTRACKER.md); its search address is
separate from Flow's playback address.

## Startup diagnostics

Flow 1.2.0 adds a unified playback journey and read-only
adviser, guided phone connection proof, server-owned settings metadata and cache
preview, steadier memory-pressure recovery, selected-file media/reuse information
and read-only runtime storage inventory. Optional private incident tracing is
advanced and default-off. See [diagnostics and setup](DIAGNOSTICS.md) and the
[implementation/verification record](docs/development/BALANCED_UPGRADE.md).
These source changes do not change the features in previously published binaries.

Flow 1.1 returns explicit preload requests when the buffer
is ready; an owned worker keeps the existing eight-second warm handoff in the
background. Same-file requests share that worker, and an episode switch or
removal cancels and joins the old owner. Reader windows continue to own playback
priorities.

**Settings → Flow → Retain diagnostic history** is opt-in and takes effect when
settings are applied (which restarts the engine). It saves `flow-history.jsonl`
in the server's state directory, with three rotating archives: at most 4 MiB
and a 256-event queue. Producers never wait for disk; dropped events and write
errors appear in Flow network diagnostics. Records contain UTC timestamps,
process-local torrent IDs, file indices, stage timings and numeric disconnect
codes. URLs, passkeys, credentials, media names/hashes and client addresses are
excluded. Existing console/file/access logging is separate and unchanged; raw
access logs can contain private URLs.

The diagnostics drawer explains metadata, peer discovery, first data,
header/index, prebuffer and bounded probe-grace waits. Metadata and first-DHT-peer
times start at torrent registration; other startup times start at preload.
Unobserved new timings show a dash. First media data is sampled from the existing
cache every 200 ms; a cached start may measure zero. These are server observations,
not the phone's decoded first frame or proof of Internet availability.

**Reuse DHT routing state** defaults on when Flow and DHT are enabled. Native
libtorrent saves only useful DHT nodes and node IDs to `flow-dht.bin`, every five
minutes and on graceful stop. State is bounded to 1 MiB, validated, and replaced
atomically; corrupt state is ignored without blocking local startup. Empty
routing snapshots do not erase previous useful nodes. Read-only mode prevents
writes; disabling DHT prevents loading and saving it. The binary routing file
contains network addresses and should not be included in shared diagnostic logs.
Persisted nodes are discovery hints. A bounded set (up to 32 per address family)
is reintroduced through libtorrent's public API after UDP listener readiness,
including listener changes; this handles late sockets without replacing native
discovery or network-change recovery.
Public-swarm and phone performance comparisons remain acceptance work.

## Build and project status

### Security boundaries in Flow 1.1.7

Browser management now requires the dashboard origin or an exact origin in
**Management origins**. Native clients retain their authentication rules. For
web-based Lampa, approve its trusted origin explicitly. Outbound integration
requests validate destinations and redirects; configure local indexers with a
private IP or localhost. Cache operations are confined below the selected root.
See [security hardening, compatibility and limits](SECURITY_HARDENING.md). These
fixes are included in 1.1.7; publishing a release does not automatically replace an installed executable.

### Modern web interface

The modern interface was merged through [PR #2](https://github.com/gnbk21/TorrServer-LT-Flow/pull/2)
into **`develop`**, the default branch. The full release packages the modern
build and accumulated Flow improvements. [PR #3](https://github.com/gnbk21/TorrServer-LT-Flow/pull/3) merged the streaming and recovery changes into `develop`;
branch artifacts identify their exact development commit.
Legacy sources remain in `web-legacy/` until real device acceptance.

It provides a playback dashboard with bounded buffer/throughput history, a
torrent library and file browser, search with explicit preparation before
playback, and settings with Apply/discard and restart warnings. **Connect phone**
offers a selectable LAN address and QR code; playback links include Just Player,
VLC and ordinary HTTP open/copy fallbacks. Seven interface languages are retained.
Ordinary LAN HTTP works without installing a PWA or service worker.

Frontend development requires Node.js 22.12 or newer and Yarn 1.22:

```powershell
cd web
yarn install --frozen-lockfile
yarn dev
```

Vite proxies server requests to `http://127.0.0.1:8090`; set `FLOW_DEV_SERVER` to
use another isolated server. Run `yarn typecheck`, `yarn lint`, `yarn test` and
`yarn test:e2e` for verification. Build with `yarn build`, then run
`go run gen_web.go` from the repository root before building the native server.
See [web acceptance record](docs/history/WEB_AUDIT.md) and
[implementation ledger](docs/history/MODERNIZATION_CHECKLIST.md) for verified behavior and
remaining device/release gates. Legacy sources remain in `web-legacy/`.

The [build workflow](.github/workflows/build.yml) compiles the web UI, server, libtorrent, and Windows dependencies, then uploads platform artifacts. A local Go-only build is insufficient; see [build instructions](build/README.md) for the CGo/C++ toolchain. Other platform targets remain in CI, but Windows x64 and Android playback are the primary Flow development path.

This fork retains the upstream API and settings format where possible. Upstream
install scripts and upstream release links still refer to **TorrServer-LT**.
Use this fork's current release assets. Flow
generates its own channel-aware release manifest, checksums, original dependency
notices and GitHub build attestations. The managed scripts verify SHA-256 and
the exact executable version; `-RequireAttestation` also requires GitHub CLI
provenance verification. Executables remain unsigned by Authenticode. See
[distribution and recovery](DISTRIBUTION.md), [current release notes](RELEASE_1_1_9_NOTES.md)
and [release verification](RELEASE_1_1_9_VERIFICATION.md).
Stable releases are tagged from `master`; ongoing integration uses `develop`.
The broader field checks remain tracked separately in [project status](STATUS.md).

Use torrents you are authorized to access. TorrServer-Flow retains the upstream [GPL-3.0 license](LICENSE) and acknowledges the work of [TorrServer-LT](https://github.com/trinity-aml/TorrServer-LT) and [TorrServer](https://github.com/YouROK/TorrServer).

### Automatic magnet metadata recovery

Flow 1.1.4 can recover stalled magnet metadata from supplied HTTPS .torrent URLs after 15 seconds. Optional free Torrage/iTorrents lookup requires enabling **Settings > Flow > Free public metadata caches**; it sends the v1 info-hash to those services. Results must match every known torrent hash. Recovery preserves the same release, native handle, tracker tiers and encryption settings. Cache misses and unavailable video peers can still prevent playback. [Behavior, bounds and privacy](METADATA_RECOVERY.md). This recovery is included in stable 1.1.4.
