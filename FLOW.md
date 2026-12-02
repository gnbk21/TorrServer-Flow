# TorrServer-Flow development state

This fork tracks `YouROK/TorrServer` on `upstream`, `gnbk21/TorrServer-Flow` on
`origin`, and preserves the archived legacy fork `gnbk21/TorrServer-LT-Flow` on
`legacy-origin`. The `develop` branch contains Flow work.

## Current release

Flow 1.3.0 adds Material 3 Expressive, bounded playback coverage and compatibility facts, capability-aware search, selected torrent subtitles, shared Recent history and optional Prometheus monitoring. It retains 1.2.0's diagnosis, guided setup, settings metadata, pressure recovery and private incident recording. Legacy and existing experiments retain their defaults; no quality reduction or mandatory full download is introduced. [Notes](RELEASE_1_3_0_NOTES.md), [acceptance ledger](docs/development/FLOW_13.md).

## Flow 1.3 additions

The published comparison baseline remains immutable Flow 1.2.0.
New JSON envelopes include `schema_version: 1`.
Existing statuses, error text, arrays and settings remain compatible. Management
routes retain authentication, trusted-origin enforcement and rate limits.
Read-only observations do not activate torrents, extend warm sessions, download
media or launch optional probes.

### Appearance and playback evidence

Generated Material 3 semantic tokens provide Iris, Lagoon and Rose palettes,
light/dark/system appearance, comfortable/compact density and 100/125/150/200%
text. New installations follow the system. A local bootstrap applies validated
saved preferences before React starts; unavailable storage falls back safely.
No font service is required. Reduced motion, keyboard focus, forced colors and
mobile navigation are supported. Ctrl/Cmd+K invokes existing navigation, pairing,
diagnostics and appearance actions, preserving authorization and confirmations.

`GET /flow/status/:hash?coverage=true` adds a versioned `coverage` snapshot;
ordinary polling omits the projection. It joins cached native evidence with at
most 256 pieces and eight frontiers, retaining the existing eight-window/512-peer
sampling limits. Resident/verified bytes, requests and sampled supplier counts
are separate. Receiving blocks are not verified bytes. Native evidence older
than five seconds does not establish current availability or queue state.
Truncation and unknowns remain visible. No sampled supplier means only none
observed among sampled connected peers, not global torrent unavailability.

`GET /flow/media/:hash/:index` reads the bounded probe cache. Container,
dimensions, codec profile, bit depth, transfer/HDR and track data are optional;
missing facts remain unknown. Browser checks advise only the internal player,
not Just Player. Direct playback is the initial path. GStreamer requires explicit
selection: remuxing changes the container; audio/video conversion re-encodes the
selected media and can consume substantial CPU or change quality. Opening the
card starts no probe or conversion.

### Search planning and source health

`GET /torznab/caps` preserves categories/limits and adds advertised generic,
movie and TV search types and parameters. The search route accepts optional
`type`, `year`, `imdbid`, `tmdbid`, `tvdbid`, `season` and `ep` alongside text
`query`. Only advertised structured parameters are sent. Cold-cache title searches
start generically while bounded capability discovery runs separately. Capabilities
expire after 15 minutes, with at most 128 endpoint/credential identities. A
structured query has at most one generic fallback when a usable title exists.
The global four-request limit, deadline, cancellation and partial results remain.
Unsupported ID-only searches report `unsupported_query`, not an empty broad
query. Legacy clients retain arrays; detailed responses add timing/query mode.

`GET /flow/search-status` is protected and cache-only. At most 128 endpoints
retain their latest 20 outcomes in memory until restart: last attempt/success,
elapsed time, authentication state, cooldown and actual query mode. Query text,
keys and credential-bearing URLs are excluded. An aggregate Jackett/Prowlarr
endpoint does not establish the health of every tracker behind it. Add trackers
in that service and configure Torznab in Flow; this does not change Lampa's
separate parser. See [RuTracker guidance](LAMPA_RUTRACKER.md).

Release badges are bounded filename interpretations, separate from verified
probe facts. Unknown seeds/sizes remain unknown. Only proven matching torrent
identities are grouped, retaining contributing sources. Filters/stable sorting
explain their effect and offer Reset; all qualities are initially visible. Search
does not probe every result or automatically choose another release.

### Selected torrent subtitles

`GET /subs/:hash/:id` lists metadata only for a one-based video ID. It returns
at most 100 SRT/ASS/SSA/VTT candidates and a truncation flag. Matching uses a
normalized basename or episode identity in the same folder or its direct
`subs`/`subtitles` folder. Ambiguous matches require selection; nothing attaches
automatically.

`GET /subs/:hash/:id?track=<file-id>&format=original|vtt` retrieves one selected
sidecar: 4 MiB maximum input, 8 MiB converted output, UTF-8/BOM, UTF-16 BOM and
Windows-1251 fallback. Escaped WebVTT simplifies ASS/SSA styling. Original mode
validates supported text grammar and preserves bytes. Binary/malformed input is
rejected. HEAD reads metadata only. No arbitrary path or external URL is accepted.

Auxiliary readers allow two fetches globally and one per torrent, with a
ten-second deadline and full boundary-piece accounting. They create no playback
session, saved position or Recent entry, and never enlarge foreground capacity.
Startup/index work, immediate readers and pressure recovery take precedence.
Insufficient capacity or protection cancellation returns `SUBTITLE_DEFERRED`;
retry or attach manually. Removal/restart/cancellation release priorities and
readers.

The global limit remains held through conversion and HTTP response ownership,
so completed cache reads cannot leave an unbounded set of converted buffers.
Subtitle response write deadlines are cleared before keep-alive video reuse.
New subtitle, Recent and monitoring errors use the versioned structured envelope
(`schema_version: 1`, `error`, `code`), with private/no-store responses and empty
HEAD bodies. Legacy error payloads keep their existing string-only shape.
The download action uses the selected signed subtitle alias, including when
raw media access requires playback tokens; renewal updates the shared link.

`POST /flow/playback-link` accepts optional `subtitle_file_index` and adds
`subtitle_path` only when selected. Existing tokens remain video-only. Scoped
`GET/HEAD /flow/play/:token/*resource` authorizes fixed named video/subtitle
aliases such as `media.mkv` and `media.srt`, plus an optional language alias.
Claim/current metadata checks precede activation. Just Player can discover HTTP
sibling subtitles; copy/download and manual attachment remain fallbacks. Browser
fetching begins only after selection and never gates video startup. Responses
are private/no-store, and subtitle bytes stay outside ordinary support exports.
When playback tokens are required, raw fetching additionally requires HTTP auth.

### Recent history and saved positions

`Flow.RecentPlaybackHistory` defaults to true and applies live. A separate local
store retains at most 200 files for 30 days without changing legacy Viewed
records. Successful non-probe video delivery records one open per logical
session, debounced across Range requests. Subtitles, preparation, warmup, probes
and failed launches do not count. Removed torrents are omitted/purged. Periodic
maintenance expires records even while collection is disabled.

`GET /flow/recent` returns `enabled`, `read_only` and `items`, with current
library titles/paths, `last_opened_at` and optional Viewed metadata.
`POST /flow/recent` accepts `{ "action": "remove", "hash": "…", "file_index": 1 }`
or `{ "action": "clear" }`. The interface offers disable, remove and confirmed
clear. Clearing Recent preserves positions/completion. This is shared local
history, not a per-user decoded watch log.

`/viewed` preserves marks/timecodes and adds optional `position_source` and
explicit `completed`. Older positions are labelled legacy saved positions;
zero-timecode marks or transferred bytes never establish completion.
`TrackTimecode` remains unchanged. The internal player reports actual position
every five seconds and on pause/close only when enabled. Resume is explicit;
Just Player receives its integer-millisecond position extra, without implying
return-position telemetry. Original filenames and ambiguous episode selection
remain available. Release, quality and warmup settings do not change.

### Optional Prometheus monitoring

`Flow.PrometheusEnabled` defaults to false and applies live. `/metrics` uses the
existing listener, WAF and access controls, without another port. Loopback is
subject to configured authentication. Other socket peers additionally require
enabled HTTP authentication and valid credentials; forwarded headers do not
establish peer identity. Reverse proxies must enforce their own access policy.

Use a **15-second scrape interval** in your separately installed Prometheus:

```yaml
scrape_configs:
  - job_name: flow
    scrape_interval: 15s
    static_configs:
      - targets: ['127.0.0.1:8090']
    # Configure basic_auth with private credentials when Flow requires it.
```

The pinned official client exports cached process/resource state, active server
requests, cache budgets/pressure/overcommit, startup outcomes, read waits, seek
recoveries and search outcomes. Units are bytes/seconds with fixed enum labels.
Filenames, hashes, addresses, tokens, queries and passkeys are excluded. Counters
accumulate until process exit, including across torrent removal. Sampled/rolling
state uses gauges; session percentiles are not averaged into a global percentile.
Scrapes trigger no probe, native scan, history-file read or download.
`flow_observations_enabled` explains absent new streaming measurements when
ordinary Flow metrics are disabled; export enables no unrelated diagnostics.
Prometheus and Grafana remain optional installations.

## Settings metadata

`GET /settings/metadata/v1` uses the existing management authentication and origin
policy. Its versioned registry describes scalar defaults, editable bounds,
choices, units, experimental/deprecated status and whether a change restarts the
engine. The web client uses this registry, retaining built-in constraints only
when an older server returns 404/405. Authentication, rate-limit and malformed
modern responses remain visible errors.

`invalid_policy` distinguishes rejected values, normalized values and historical
API permissiveness (`legacy`). `legacy_zero` identifies a zero migration sentinel
accepted by the API while the editor requests an explicit effective value. Cache
and connection zero sentinels remain compatible. Cross-field constraints and
durable saved/effective state still apply. Rate limits are KiB/s; media rates use
Mbps or decimal MB/s; cache sizes use MiB. The apply preview shares the actual
cache-budget allocator and explains live versus engine-restart application.

`Flow.SecurityProfile` remains in saved configuration/API for compatibility but
is deprecated and hidden in the normal editor. Browser origin enforcement uses
the explicit management origin/hostname policy, authentication and rate limits;
the old compatible/restricted choice does not change it.

## First implementation milestone

Flow settings live under `BitTorr.Flow` in the existing settings JSON and are
also returned by the existing `POST /settings` API. Existing settings files
without a `Flow` object receive the documented defaults. An older web client
that omits `Flow` when saving settings preserves the current Flow values.

The `GET /flow/status/{hash}` endpoint reports the current startup stage and
per-session playback, cache and Range diagnostics. It follows the
`--httpauth` management setting. The endpoint does not create
a new cache. Range traces are disabled by default; set
`BitTorr.Flow.RangeTraceEnabled` to `true` to keep the latest 128 requests per
logical session in the diagnostic response. `DebugFlow` additionally emits JSON
trace lines to the server log. A trace classification is a hint and never affects
HTTP responses.

Preview 2 permits `?traces=false` to omit optional history during ordinary
polling. Default API responses remain compatible; the modern UI requests full
histories only while the diagnostics drawer is open. Current release and
verification status is recorded in [STATUS.md](STATUS.md).

The startup path uses the upstream preload's container-aware tail reservation
and MP4 `moov` refinement. It first schedules a configurable bootstrap head
(default 16 MiB) plus the upstream tail. It then fills at least the provisional
32 MiB head target. If ffprobe is available, it runs after bootstrap in a
separate goroutine. A credible bitrate can raise the head target, capped at
128 MiB by default. The player waits at most the configured 1500 ms probe grace
after the provisional gate is satisfied. A failed or unavailable probe leaves
the provisional target in place. The internal probe reader remains separate
from player session grouping.

The default warm timeout is 600 seconds. On the last player reader close, a
small region around its playhead remains protected in the existing piece cache
until reconnect or timeout. Status polling does not reset this deadline.
Setting `BitTorr.Flow.Enabled=false`
restores upstream's timeout and percentage-based preload behavior. The
`Connection: close` removal remains an HTTP compatibility fix in both modes.

## Adaptive buffering and seek follow-up

`BitTorr.Flow.AdaptiveReadAhead` defaults to true. The existing cache window
now chooses a bounded forward reach from probed/derived bitrate and, after
enough valid progress samples, observed playback consumption. Its starting
target is 45 seconds (`TargetBufferSeconds`) with a 180-second ceiling
(`MaxBufferSeconds`). Download sustainability and recent piece waits can raise
the target; a healthy swarm can lower it. The cache's configured budget and
upstream head/tail pins remain authoritative. Setting `AdaptiveReadAhead=false`
restores the upstream percentage-based window without disabling other Flow
features.

Flow diagnostics now include observed rate/confidence, chosen forward window,
target buffer seconds, first body-byte timing, and seek/warm Range TTFB. Buffer
ahead counts contiguous readable blocks, including a partial piece being served
responsively. These are server measurements; player-visible seek and resume
times still require the phone. A multi-file offset bug in the existing blocked
piece cleanup was corrected so a completed seek cannot leave an obsolete
piece forced indefinitely.

## Reproducible comparison protocol

The original evaluation baseline was MatriX.145.LT-1.1.9. Obtain the baseline
separately and record its exact version. Before claiming a playback improvement,
run it and a Flow build with separate `--path` directories, the same torrent
corpus and cache settings, and
the same PC, LAN and Just Player version. Do not share the production
`config.db` between concurrent processes.

Record at least these classes: 5–10 Mbps 1080p, 15–40 Mbps 4K, 50–100 Mbps
REMUX, 100–150+ Mbps peaks, weak swarm, and seek-heavy playback. For each,
capture the Just Player Range pattern, time to first playable frame, warm
reconnect Range TTFB, seek recovery, stalls, peak RSS and CPU. Include MP4 with
front and rear `moov` and MKV with non-linear index access. Repeat runs and
compare p50/p95/p99 where the sample size permits. Record the torrent hashes
and file indexes privately so later runs reuse the same data. Do not publish
copyrighted media or credentials as fixtures.

Adaptive scheduling and the Windows service/tray are implemented. Further swarm
tuning still needs comparative measurements. Custom DNS and external providers
are conditional extensions, not active features. No comparative performance
result is asserted by this document. See [the audit](docs/history/AUDIT.md) for remaining
implementation and validation gaps.

## Windows build and self-test

### Windows background service

From an elevated PowerShell window, the Windows binary supports:

```powershell
./TorrServer-LT-windows-amd64.exe --service install
./TorrServer-LT-windows-amd64.exe --service start
./TorrServer-LT-windows-amd64.exe --service stop
./TorrServer-LT-windows-amd64.exe --service restart
./TorrServer-LT-windows-amd64.exe --service uninstall
```

Install uses Automatic (Delayed Start), the wildcard HTTP listener, and
`%ProgramData%\TorrServer-Flow` for service data by default. Supply `--path`
and other ordinary server flags during install to retain them in the service
command line. Service logs default to `flow.log` in that data directory.
External DNS is no longer checked before the local server starts. The service
has no interactive window; open the HTTP UI from a browser. The tray companion
is separate from the service.
Preview 2 installs the service under the restricted `NT SERVICE\TorrServer-Flow`
account, with explicit access to its state directory and executable. See
[DISTRIBUTION.md](DISTRIBUTION.md) for managed installation, authenticated update
and recovery commands.
The authenticated `/flow/network` endpoint reports local address readiness,
the next check, and reannounce attempts. `ADDRESS_READY` means a usable local
address exists; it does not certify Internet or tracker reachability. The
separate `connectivity` field stays `INTERNET_WAIT` until a tracker reply,
becomes `DEGRADED` after a later tracker error, and returns to `ONLINE` after
another reply. Flow checks periodically and retries with bounded backoff when
addresses are absent or a reannounce operation fails.
At startup the HTTP listener binds before libtorrent initializes; `/echo` and
`/flow/network` remain available during that brief initialization, while other
routes return 503. Service stop closes listeners and gives active HTTP requests
up to five seconds to finish before closing the torrent session and database.

### Windows tray companion

Run `tray/FlowTray.ps1` in Windows PowerShell with `-STA` in the user session.
The **TorrServer-Flow-Tray** CI artifact packages the script separately from
the server executable. For example:

```powershell
powershell.exe -NoProfile -STA -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File .\FlowTray.ps1
```

The tray reads the local authenticated `/flow/tray` endpoint every five seconds
and shows server state, active torrent, download speed, playable buffer and peer
count. Its menu opens the UI, requests an elevated service restart, pauses or
resumes torrent activity, and exits the tray without stopping the service.
When HTTP authentication is enabled, pass a credential only for loopback use:

```powershell
powershell.exe -NoProfile -STA -WindowStyle Hidden -ExecutionPolicy RemoteSigned -File .\FlowTray.ps1 -Credential (Get-Credential)
```

### Swarm profiles

`BitTorr.Flow.SwarmProfile` in `settings.json` accepts `legacy`,
`conservative`, `balanced`, `aggressive`, or `custom`. Restart the server after
changing it. `legacy` preserves the fork's prior libtorrent values and remains
the default until a controlled benchmark supports changing the default.
`conservative` leaves swarm tuning near libtorrent defaults. `balanced` uses
50 connection attempts and a 50-peer connect boost; `aggressive` uses 100 and
80. These are experimental choices, not proven faster on every network.
`custom` applies only positive values supplied in `SwarmCustom` for
`ConnectionSpeed`, `TorrentConnectBoost`, `PeerConnectTimeout`, `PieceTimeout`,
`RequestQueueTime`, and `MinReconnectTime`; zero leaves that libtorrent value
untouched. Cache limits, proxy settings, upload choices, and active-torrent
queue protection are retained for every profile. Development builds after
Preview 2 `.5` also retain healthy seeders while a lazy/warm torrent has zero
piece demand. Preload raises priorities without a pause/resume disconnect.
See [the startup investigation](docs/history/PERFORMANCE_AUDIT.md) for controlled before/after
measurements and the remaining real-player validation.

The authenticated `/flow/status/<hash>` response also includes a bounded
tracker event summary by protocol and host. Its identifiers hash the original
URLs; paths, queries, userinfo, and tracker passkeys are never returned. A
tracker reply is reported as success only after libtorrent emits that reply.
Debug logging also redacts tracker alert messages that may contain passkeys.

The web settings dialog has a **Flow** tab for the startup buffer, adaptive
read-ahead, warm mobile sessions, network retry bounds, swarm profile and
diagnostic switches. The main cache control provides 256, 512, 1024, 2048 and
4096 MB presets plus a custom size. Choose a preset according to available RAM;
none is presented as a universal recommendation. A torrent card opens live
Flow diagnostics during playback, including buffer seconds, measured download,
cache use, peer count, piece waits, seek recovery and tracker status. The
status endpoint is authenticated like the existing settings API. Saving
settings restarts the torrent engine and stops active streams; the newly
selected swarm profile applies during that restart.

The Windows executable depends on native libtorrent, Boost and OpenSSL. The
repository's `.github/workflows/build.yml` builds those dependencies on Ubuntu
with MinGW-w64 and uploads a `TorrServer-LT-windows-amd64` artifact. After
creating a GitHub fork, push this `develop` branch to it, then run the **build**
workflow with **Run workflow** and select `develop`. Download the Windows
artifact after it succeeds. This is the supported reproducible Windows build
route; a local Go-only build cannot link libtorrent.

For a local side-by-side test, start each executable from a separate PowerShell
window, with separate ports and fresh state directories. For example, from the
parent `torrs` directory (adjust executable names to match the artifact):

```powershell
./TorrServer-LT-windows-amd64.exe --port 8090 --path ./baseline-test
./TorrServer-Flow/TorrServer-LT-windows-amd64.exe --port 8092 --path ./flow-test
```

Do not point either process at the existing `torrs/config.db`. Configure both
with the same cache, peer, and other upstream settings. Import the same legal
test torrents in both instances. On the phone, open the respective LAN URLs
and play the same files in Just Player. Run each case more than once, alternating
the server order so swarm changes do not favor one build. Capture the Flow
diagnostics at `http://<PC-LAN-IP>:8092/flow/status/<torrent-hash>`; if HTTP
authentication is enabled, use the same credentials as the web UI. The Range
trace is opt-in in `flow-test/settings.json`: set
`BitTorr.Flow.RangeTraceEnabled` to `true` while the Flow process is stopped,
then restart it. Record Just Player version, startup to first frame, any stalls,
seek recovery, phone disconnect/reconnect delay, and server CPU/RAM for both.
The API's TTFB and startup timings are server observations; first playable frame
must be measured on the phone.

`buffer_exhaustion_seconds` estimates when the contiguous playable buffer will
run dry at the current measured download and consumption rates. A
`buffer_warning` is raised below 30 seconds during active playback; the field
is absent when the buffer is not draining or a rate cannot be estimated.
