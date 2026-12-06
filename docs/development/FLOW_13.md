# Flow 1.3 implementation and acceptance ledger

Authoritative scope: the owner's 2 November 2026 Flow 1.3 plan. This ledger
tracks execution, rather than replacing or reducing that plan. Baseline:
`MatriX.148.Flow-v1.2.0`, source
`aaf2bc583d196d376751dccf265242273eaad89d`. Baseline receipts and generated
evidence live in `_out/flow13`, outside source control. The running personal
installation, credentials, settings and reviewed standalone preview are protected.

| Stage | Concrete acceptance requirements | Status |
|---|---|---|
| 0 | Source/toolchain/API/settings/assets/screenshots and playback baseline receipts; complete parity inventory | Receipts/screenshots captured; complete 80-trial comparison retained |
| 1 | Generated semantic tokens, three palettes, light/dark/system, density, text scales, prepaint preference recovery | Implemented; token/contrast/bootstrap/unit checks pass |
| 1 | All four production destinations and existing workflows use expressive components; adaptive navigation and sheets | Integrated; 154 existing browser scenarios and all three lab repeats pass |
| 1 | Command palette, keyboard/focus, motion, reduced motion, forced colors, seven complete locales | Implemented; all 102 critical Chromium/Firefox/WebKit checks pass |
| 2 | Versioned bounded cache/native coverage; truthful freshness, verification, supply and index/frontier states | Implemented; actual refined preload/reader index pins reconciled; targeted race checks pass |
| 2 | Cache-only enriched media; advisory browser compatibility; explicit conversion choices | Implemented; targeted checks pass |
| 3 | Advertised structured Torznab queries, bounded capability cache, cold generic search and one fallback | Implemented; targeted planner/cache/cancellation checks pass |
| 3 | Bounded redacted endpoint health/history, timing/query mode, aggregate-source distinctions and setup guidance | Implemented; privacy/bounds checks pass |
| 3 | Parsed release badges, unknown values, identity-only source grouping, explainable filters and stable sorting | Implemented; unit checks pass |
| 4 | Metadata-only exact/episode subtitle matching and bounded candidate listing | Implemented; integration proves no media download/probe/session from listing |
| 4 | Auxiliary reader admission, pressure/startup protection, encoding/conversion limits and full cancellation cleanup | Implemented; unit/native v2/hybrid and combined integration checks pass |
| 4 | Scoped subtitle capability aliases, browser tracks, Just Player sibling discovery and manual fallbacks | Implemented; byte/scope/browser checks pass; physical player acceptance unavailable |
| 5 | Bounded shared Recent history, disable/remove/clear, compatible Viewed metadata and truthful provenance | Implemented; persistence/provenance/integration checks pass |
| 5 | Real internal-player position reporting, explicit saved-position handoff and existing episode/warmup reuse | Implemented; component/intent checks pass; physical handoff acceptance unavailable |
| 6 | Default-off protected Prometheus endpoint, fixed-label monotonic aggregates and cache-only scrapes | Implemented; authentication/privacy/monotonicity/integration checks pass |
| 7 | Regression/security/native/browser/locale/performance/distribution checks and complete documentation | All 58 required source jobs pass, including the corrected 80-trial comparison and native macOS ARM; measured latency/RSS costs disclosed; all exact-tag and downloaded-package gates passed |
| 7 | Isolated candidate package, rollback compatibility, final scope reconciliation and qualified release | Public stable Latest on 4 November 2026; eight platforms/35 assets and three container architectures verified; field limitations disclosed |

## Production parity inventory

Retain Overview/active/warm streams, Library pagination/categories/filter/sort,
torrent details and progressive file/episode navigation, add magnet/hash/URL and
torrent upload, Rutor/JacRed/Torznab search, direct/external/internal playback,
M3U/copy links, viewed marks/timecodes, optional GStreamer/audio/embedded and
uploaded subtitles, metadata edits/poster lookup, remove/cache controls, Flow
pause/retry/warmup/preparation, verified reuse/web seeds, network/Range/timeline/
storage/resource diagnostics, private incident/support exports, LAN pairing,
backup preview/apply, runtime/developer storage views, complete settings metadata
and draft/saved/effective states, General/Flow/Network/Integrations/Security/
Advanced settings, WAF/HTTPS/auth, DLNA/Bonjour/WebDAV/FUSE configuration,
service/tray state and confirmed destructive actions. Backend state remains
authoritative; no server settings autosave or mutation replay.

## Defaults and acceptance boundaries

New useful presentation and local Recent history are enabled. Position tracking
retains the saved TrackTimecode value. Subtitles require selection. Prometheus
and conversion remain opt-in. Existing profiles, experimental controls, privacy
consents and trusted origins are unchanged. No paid provider, new engine,
automatic release/quality changes, companion app or default two-hour test.
Controlled native/browser results are separate from physical phone, public-swarm
and long-duration field acceptance. Missing acceptance is never called passed.

## Evidence and unresolved acceptance

- Baseline source/toolchain/API/settings/asset receipts, 1440/375-pixel screenshots
  and isolated calibration are under `_out/flow13/baseline`. The original published
  Windows executable SHA-256 is
  `447e488ac091ddd0f3dc5947295ff1392b68501925f215a854abd81a2952669f`.
- Targeted backend checks passed for settings, Flow, search status, JacRed,
  Torznab, cache storage, torrent lifecycle and HTTP APIs. Web iteration checks
  passed 163 tests with one existing skip, type checking, lint, token sync,
  bootstrap recovery and production build. These are not final tagged gates.
- `integration-r3/report.json` proves metadata-only observation, original and
  escaped subtitle bytes, selected token scope, authenticated Recent/provenance,
  process-monotonic metrics and unchanged idle expiry. The five existing MP4/MKV
  head/tail-index and variable-rate fixtures include seeks, cancellation and
  overlapping readers. Native TCP/uTP v2/hybrid auxiliary transfer also passed.
- Initial browser failures and traces were retained. Closed-details overflow and
  command-palette focus teardown were corrected. All six focused large-list and
  command workflows pass across Chromium, Firefox and WebKit. Earlier 81 passing
  critical checks do not replace the final complete rerun.
- The final critical rerun passed all 87 cases, including automated accessibility
  audits of Overview, Library, Search/Add and Settings in all six palette/mode
  combinations, all text scales, seven languages, Unicode/progressive files,
  focus return, reduced motion, forced colors and truthful Recent handoff.
  Navigation clearance was corrected for bottom bars versus side rails.
- The full native package inventory, vet and race runs passed. Subsequent targeted
  race checks cover actual refined index pins, auxiliary native completion and
  foreground eviction, Rutor unknown metadata and cold-query batch/fallback
  behavior. All 124 harness/workflow tests passed. Source-bound hosted checks
  remain required; the earlier Full script receipts retain their UI failures.
- All 150 ordinary browser scenarios passed. The production lab then caught an
  eager Recent confirmation-dialog import (215,055 gzip bytes) and loading-state
  layout shift. Dialog code is now lazy and Recent reserves consistent space,
  including an explicit unsupported-server state. Nine additional three-browser
  Recent checks pass. The final serial three-run lab records 201,896 gzip bytes,
  LCP 1,220/1,224/1,244 ms and zero CLS; input, import, diagnostics and settings
  budgets also pass. A prior slow-start outlier and all earlier failures remain
  preserved (`lab-startup-outlier`, `lab-layout-shift-failure`,
  `lab-initial-budget-failures`); no best-run-only claim is made.
- A native race test also closes the admission/shutdown gap: a reader published
  after a cache begins closing is rejected/cancelled, rather than waiting for
  the normal ten-second subtitle deadline. Active engine/cache close cannot
  retain an auxiliary reservation.
- Final subtitle admission spans conversion/response buffers, with a bounded
  write deadline that is reset on keep-alive reuse. Signed download/renewal links
  share the same selected capability. Metadata HEAD does not acquire fetch
  admission. Encoding checks include both UTF-16 byte orders and UTF-8 BOM.
  The query-preservation fixture now handles capability discovery separately.
  One prior history drain exceeded its existing one-second test budget; the
  unchanged test passed three isolated repeats, then the affected full packages
  passed serial race checks. Both original failures remain recorded in
  `subtitle-final-race.log`; they were not deleted or counted as passing runs.
- A cold Library shortcut could defer feedback until lazy code arrived (one
  observed interaction was 2,720 ms). Dashboard shortcuts and command navigation
  now reuse the navigation bar's immediate commit behavior. A held-module test
  proves loading appears before that module is released; modified clicks retain
  browser behavior. All 18 affected workflows pass across three engines and all
  three unchanged lab-budget runs pass after this correction. Earlier results
  remain in `lab-cold-shortcut-failure`. Preview as well as development test
  servers reject unmocked API paths locally; a direct HTTP check proves this.
- Combined observer trials reproduced auxiliary starvation: four healthy runs
  delivered every video byte correctly, but both observed runs deferred every
  selected sidecar. Explicit sidecars now receive bounded 5–9-second deadlines
  in the existing reconciler, behind urgent video demand, and admission checks
  verified required pins across active caches. Missing pins, waits and pressure
  still cancel/defer auxiliary work. Both corrected healthy observed runs fetch
  subtitles during playback; the interrupted burst trial and original failures
  are retained. The complete final observer comparison remains required.
- ID-only searches now check versioned structured-search support once per search
  before contacting older Torznab routes; absent support cannot become an empty
  broad query. Title searches retain their immediate path. Authentication and
  service failures keep their own explanations. Internal-player position reports
  coalesce the latest pause/close behind an in-flight report instead of losing
  that observation or replaying the earlier mutation. All 172 web unit tests,
  type/lint/build checks and 125 harness checks pass. Cache/torrent/API race
  checks pass. The local entry point bounds worker creation; earlier sandbox
  permission/worker-start failures remain separate, preserved evidence.
- Hosted checks of `4b8e98ca` passed CodeQL, all 99 critical browser cases, the
  web lab, native builds and most controlled suites. Linux's combined observer
  gate reproduced the same sidecar starvation. A mixed-peer trial failed before
  torrent upload when libtorrent bound the next port after successful preflight;
  it is retained as listener-admission evidence, not waived as streaming success.
  macOS Intel built successfully; the ARM job never received a runner. These
  earlier results do not replace final exact-source platform gates.
- Full local verification of clean source `14596076` passed all 19 steps
  (`_out/verification/20261103T092307448/receipt.json`): native build, package
  inventory, unit/vet/race, harness tests, 154 ordinary browser cases, 99 critical
  three-browser cases and all three production lab repeats. This supersedes,
  without deleting, the earlier incomplete Full receipts.
- All eight corrected combined high-bitrate trials passed with 450,000,000
  byte-checked video bytes each, zero delivery behind schedule and successful
  subtitle retrieval in every observed trial (13 successful active fetches).
  Healthy observer/control median peak RSS was 865,370,112 / 831,248,384 bytes;
  burst RSS was 861,009,920 / 839,315,456 bytes. These bounded observer costs do
  not cross both RSS regression thresholds. The two repeats per mode are an
  overhead check, not a speed claim or a replacement for the five-rotation
  immutable-baseline comparison (`observers-accepted-source/report.json`).
- The final Windows combined integration and isolated rollback check passed.
  Published 1.2.0 read the candidate's legacy 42.5-second saved position and
  settings without modifying the source fixture backup. An earlier invocation
  referenced a nonexistent fixture directory and failed before starting Flow;
  that invocation remains recorded separately. Actual candidate desktop/mobile
  screenshots and timing receipts are in `candidate/ui`. Review corrected two
  presentation defects: an unsampled resource snapshot appeared as a zero cache
  budget, and a QR placeholder could be white on white in light mode. Resource
  samples now distinguish unknown from measured zero; QR generation separates
  loading/failure and preserves black-on-white fallback text. The presentation
  changes pass 177 unit tests, all 99 critical browser cases and three lab runs.
  They change no backend scheduling, HTTP media or observation execution path.
- The owner declined further personal-settings backup investigation on
  3 November ("nevermind"). No personal installation/state was changed or copied.
  The separately staged candidate uses isolated state; the existing installer's
  verified state-snapshot/rollback path remains required before any real update.
- The first correctly rotated Linux comparison completed all 80 trials with
  exact bytes and no timeouts. It flagged mixed seek p95 in healthy/Legacy
  (46.1 to 879.6 ms) and mixed-peer/Adaptive (623.8 to 1,139.8 ms). No RSS flag
  occurred. Raw fixed-offset seeks include both header/index re-reads and remote
  positions; warm versus evicted state was not recorded. Those flags are open,
  not waived. The harness now records verified cache residency before each
  mixed seek and the matched workflow additionally requires four independently
  byte/request-verified cold recoveries per trial. Original mixed results and
  their flags remain visible; cold results do not overwrite them.
- A deeper acceptance check reproduced a separate Recent defect in rc.2:
  explicit player header/index probes could create history entries. Recent now
  reuses request-purpose evidence even when metrics/classification presentation
  is disabled. Whole short clips are classified as video rather than an entire
  file falling inside the eight-MiB tail window; partial headers and long-file
  indexes stay probes. HTTP Range/status/media bytes are unchanged. The old
  executable's failed reproduction is preserved in `player-probe-reproduction`;
  targeted Flow/torrent/API race checks and all 128 harness checks pass. Final
  integration and measured comparison of this correction remain required.
- rc.3's combined integration now proves player header/index probes stay out of
  Recent while actual delivery of all five media fixtures is retained. Four
  instrumented smoke trials also pass verified cold-read and byte checks. Their
  two rotations validate the measurement method, not final performance
  acceptance. The cache snapshots distinguish the last warm header re-read from
  earlier nonresident seeks. Final five-rotation flags remain subject to review.
- New subtitle, Recent and monitoring failures now include schema version 1 and
  no-store headers through the existing error mechanism. Legacy error maps stay
  string-only; status/code/text are preserved. HEAD failures remain body-free.
  Full API race checks and focused version/authentication/alias/admission tests
  pass. The combined integration additionally checks failure-envelope versions.
- Source `6cdc1d6f` passed hosted build run 41619859190, macOS run 41619859206,
  branch checks 41619859459, CodeQL 41619859453 and optional-player checks
  41619859188. Later UI/harness changes still require their own source-bound
  gates; these completed runs do not qualify an unbuilt later revision.
- Actual Chromium tab zoom at 100/200/400 percent exposed Settings actions
  obscuring the form at a 316-by-201 CSS-pixel viewport. The action bar now
  becomes static when it and compact navigation consume half the viewport.
  Twelve real tab-zoom checks pass, followed by all 102 critical cases across
  three browser engines. All 177 web unit tests pass (one existing skip), as do
  type/lint/build and three production lab repeats. Initial JS is 201,978 gzip
  bytes, below 204,800; LCP is 1,104/1,072/1,080 ms and CLS is zero in those
  controlled lab runs. Raw evidence is retained in `zoom-evidence-20261103` and
  `native-zoom-corrected`; earlier zoom failures remain intact.
- Comparison capture now retains native failed bytes, verified resident cache
  turnover, RSS availability and resource/pressure states. Cache turnover is an
  observed lower bound, not a claimed exact eviction count. Unavailable RSS is
  unknown rather than zero; no pressure recovery is claimed without a pressure
  observation. All 133 harness checks pass. Four collector smoke trials retain
  exact bytes, zero native failed bytes and complete resource measurements, but
  flag cold-seek p95 (two-run medians 314.9 to 642.7 ms). This remains open for
  repeated diagnosis, not accepted or hidden as a passing performance result.
  The workflow shards profiles and uses 40-second measured playback including
  both outage windows, retaining all five rotated pairs per profile/scenario
  (80 trials overall). The earlier 60-second workflow and its raw results are
  preserved; shorter feedback does not remove platform/security gates.
- The final source-bound comparison, run 41628583946 at `09c0b9c4`, completed
  all 80 rotated trials: 50.4 billion exact video bytes, 320 peer-request-verified
  cold reads, zero native failed bytes, zero timeouts and no latency threshold
  flags. All eight reports retain cache-turnover and resource observations.
  This is the complete comparison, not selection of the best trial. Earlier
  mixed seek flags remain preserved: their fixed offsets mixed warm/cache-race
  states with network fetches. The separate cold-read proof removes that
  ambiguity; it does not retroactively erase those earlier measurements.
- One final workload retains a resource flag: outage/Legacy median peak RSS
  increased from 929,497,088 to 1,080,672,256 bytes (about 144 MiB, 16.3%). Both
  versions kept resident cache within the configured 512 MiB allowance. Peak
  samples show allocated Go heap persisting through cache turnover/cold seeks,
  including after resident data contracts; the baseline also exhibits this
  pattern in individual trials. The longer 60-second comparison had no RSS
  flag. These observations do not establish a leak or prove a GC root cause.
  The higher peak is retained as a measured resource limitation, not called
  fixed or advertised as a memory improvement. No pressure episode occurred in
  this comparison, so it cannot establish live-pressure recovery performance.
- The source Linux race gate exposed a pre-existing wall-clock test assumption:
  demand and verification can straddle a second, yielding two averaging bins
  with one MiB total delivery. The failed result was 524,288 bytes/s over two
  samples, not duplicate bytes. The assertion now verifies total delivery and
  still rejects double accounting. A deterministic boundary test and both
  affected tests pass 100 race-detector repeats. The original CI failure is
  retained in `linux-validation-09c0b9c4.log`; the correction changes tests only.
- GitHub cancelled the source ARM Mac job without allocating a runner, with
  explicit hosted-capacity annotations. Release preparation uses the supported
  `macos-26` ARM image while retaining the Intel image. Previously verified ARM
  binaries report a macOS 15.0 minimum in their Mach-O load commands; compiler,
  Boost, CMake and final-link deployment flags now preserve that minimum.
  Native receipt identity includes those compiler/recipe changes, and the Mac
  gate checks both produced binaries' minimum OS versions before upload.
  Native ARM unit tests and execution probes remain mandatory. Subsequent CI
  runs use `macos-15` (matching `MACOSX_DEPLOYMENT_TARGET=15.0`) to avoid hosted
  `macos-26` runner capacity starvation while preserving identical ARM output. The alternative
  image is [generally available](https://github.blog/changelog/2026-02-26-macos-26-is-now-generally-available-for-github-hosted-runners/);
  this is not permission to omit the ARM platform or reuse an older binary.
  The first alternate Intel attempt rejected Boost 1.85's unsupported
  `macosx-version-min=15.0` property. The compiler-driver minimum remains
  explicit; the unsupported Boost property is removed. That failed attempt is
  preserved, and corrected native builds must pass before release approval.
- PR #14 merged as `182b3ac2`. The source six-platform build (41626944421)
  passes after its diagnosed fixture retry, including all ten high-bitrate,
  eight parallel-streaming and eight controlled-integration roles. The original
  failed attempt remains retained. Corrected release source `614f5066` passes
  CodeQL run 41675442575 (Actions, JavaScript/TypeScript, Windows guard, Go and
  real C++ bridge), with no open findings on that branch. This does not claim
  vulnerability-free software or waive existing documented limitations.
- Published 1.2.0 Intel and ARM binaries were downloaded independently, matched
  against their immutable BUILDINFO checksums, and both report macOS 15.0 in
  their load commands (`published-mac-minimum/receipt.json`). The deployment
  flags therefore preserve the actual published minimum. Corrected Mac run
  41675283140 subsequently passed both native architectures, including ARM unit
  tests and both version probes, after its initial runner-admission failure.
  The later final-source run 41685516612 still awaits ARM runner admission;
  its Intel build passed. That pending attempt is not a completed ARM test.
  The owner chose to finish all source checks before
  changing release approval or starting the tagged build; approval remains off.
- Final metrics-policy review reproduced rejection of an authenticated socket
  peer with a scoped IPv6 address (`[fe80::1%en0]:port`). The peer parser now
  accepts standard scoped addresses and normalizes IPv4-mapped loopback;
  remote authentication, configured authentication on loopback, and rejection
  of forwarded-address spoofing remain enforced. The failing reproduction and
  three passing race-detector repeats are retained. This changes only the
  monitoring peer parser, not streaming, scheduling, cache allocation or UI.
  Corrected source `d10da975` passes full six-platform build run 41686038062
  and CodeQL run 41685509654. Its full local API race run and isolated rc.5
  combined integration also pass. Final-source macOS ARM remains pending.
- The initial 40-trial comparison preserved zero byte failures/timeouts, but
  flagged seek latency/RSS. Review discovered that the old harness's odd-round
  reversal cancelled its two-policy rotation, always placing the baseline first.
  That defect is fixed and unit-tested. The old evidence remains preserved as
  `comparison-default-r2`; it does not establish performance acceptance. A custom
  same-toolchain baseline build is diagnostic only and cannot replace the pinned
  published baseline. No speed or memory improvement is claimed.
- Final-source hosted integration and all eight observer trials pass. Observer
  healthy median peak RSS is 893,550,592 versus 874,717,184 bytes for control;
  burst is 840,990,720 versus 909,625,344. These are bounded overhead observations,
  not evidence of a general memory or speed improvement. The final-source
  five-rotation comparison is run 41722823135. All 80 media deliveries were
  byte-correct, but one candidate's measurement failed cold-admission proof:
  the piece had zero resident bytes in a non-atomic cache snapshot, then arrived
  without a new peer request. That run is not counted as accepted. Its ordinary
  mixed-seek flag (1.46 versus 323.35 ms median p95) again mixes verified-resident
  and nonresident offsets; the explicit cache states are retained, rather than
  interpreting it as a matched cold-seek regression.
- Both macOS architectures now pass final-runtime run 41685516612, including
  ARM unit tests and standard/GStreamer execution probes. GitHub assigned the
  ARM runner on its fourth attempt after three capacity-admission failures;
  every attempt and provider annotation remains preserved.
- The cold-measurement harness now admits at most twelve distinct byte-checked
  observations to establish four actual peer-request-proven cold reads. An
  unproven in-flight/cache arrival is retained separately, never promoted to a
  cold proof or included in its latency percentiles. Resource samples include
  those observations. A timeout, integrity error, missing geometry or exhausted
  admission still fails immediately; delivery failures are never retried. Three
  deterministic policy regressions and all 136 harness tests pass. No runtime,
  scheduler, profile, cache or web source changed. The corrected bound comparison
  and corresponding source gates remain required.
- Corrected comparison 41727237439 at `a70d15f0` passed all 80 trials, with
  50.4 billion exact video bytes, 320 proven cold reads, no unproven admissions,
  zero native failed bytes and no timeouts. All eight reports and their hashes
  are retained in `comparison-a70d15f0` and
  `final-comparison-a70d15f0-receipt.json`. The failed earlier cohort remains
  retained; it is not promoted to acceptance by this successful run.
- Performance review retains four final flags. Median per-trial cold-seek p95
  is 548.38 versus 871.02 ms for healthy/Adaptive, 1,174.21 versus 1,529.64 ms
  for mixed-peer/Legacy, and 435.86 versus 984.82 ms for outage/Adaptive.
  Outage/Adaptive median peak RSS is 959,315,968 versus 1,118,392,320 bytes
  (about 152 MiB, 16.6%). Both resident caches stay within 512 MiB; pressure
  remains normal. The outage candidate also retains more allocated Go heap
  and greater sampled cache turnover; healthy CPU medians are nearly identical
  (18.49 versus 18.46 seconds). These observations do not establish causation
  or a leak. First-piece cold waits and mixed-peer tail waits vary between
  individual runs; native source/patches are unchanged from 1.2.0. The earlier
  complete cohort had no latency flags, whereas this cohort does. Accordingly,
  these are disclosed measured performance costs, not called fixed, erased by
  the earlier favorable cohort, or presented as a universal speed improvement.
  Integrity and continuous delivery meet their gates; long-duration/phone
  acceptance and precise attribution remain separate limitations.
- Source build 41725497765 passes all 42 required jobs at `a70d15f0`: six
  platforms, Linux unit/vet/race/vulnerability checks, inventory/service tests,
  eight integration groups, ten high-bitrate cases, eight parallel-streaming
  cases and two native capture jobs. All 122 high-bitrate trials and all eight
  combined observer trials are byte-correct. CodeQL run 41725498614 passes all
  five jobs, with no open branch findings returned. The separate 90 Mbps
  straggler/Legacy cohort retains another cold-seek p95 flag (335.33 versus
  895.91 ms median per trial); preload medians remain approximately 6.01 seconds
  and native failed bytes remain zero in both versions. Individual cold tails
  vary up to 1.45 versus 2.45 seconds. This is another disclosed measured cost,
  not an experiment promotion, a timeout, or a claimed fixed regression.
  Final-source macOS ARM is the remaining source gate; failed runner-admission
  attempts remain preserved. Release approval remains off until it passes.
- Full local verification and visual parity have passed at the explicitly
  identified sources above. The corrected final-source comparison,
  exact-tag distribution/provenance gates and downloaded-package verification
  remain open. No default two-hour test has been introduced. Real Android/Lampa/
  Just Player subtitles, resume, reconnection and a manual screen-reader smoke
  check are not established by controlled browser/native tests.

## Source qualification and release staging

On 4 November, all **58 of 58 required source jobs** at `a70d15f0` passed:
build 41725497765 (42 jobs), macOS 41725497443 (three), CodeQL 41725498614
(five), and corrected comparison 41727237439 (eight). The final macOS ARM
attempt executed native unit tests and standard/GStreamer version probes; it
was not accepted merely for receiving a runner. The source receipt is
`_out/flow13/source-qualification-a70d15f0.json`. Performance flags above remain
disclosed measured costs, and physical field checks remain unverified.

The owner's condition to wait for all source checks is satisfied. Automatic
approval review nevertheless rejected the subsequent legacy approval change:

> The command sets stable_approved=true and clears remaining while exact-tag,
> packaging, provenance, and runtime gates are still pending, recreating the
> previously rejected misleading release state and potentially enabling
> premature publication.

The rejected command did not change approval or create a tag/release. No
alternate tag, workflow, flag or indirect path was used to bypass that decision.

The concrete proposed action was to set the existing `stable_approved` flag and
clear the completed source-preflight list solely to start the private staged
1.3 build, while explicitly recording exact-tag acceptance as **false**. The
current workflow requires this flag before it can run the tagged gates. Its
full scope, exact-tag draft policy and mandatory native/platform/security/
packaging/provenance gates would remain unchanged. Public Latest promotion
would still require all those gates and independent downloaded-package runtime
verification. On 4 November, the owner explicitly answered **"Approve private
draft build"**, then clarified that the final deliverable must be a **public
final 1.3 release**. That approval is now recorded. Staging is temporary;
publication as stable Latest remains required after the mandatory gates pass.
Exact-tag acceptance and public publication were kept false until independently verified. Both are now complete, as recorded below.

The initial tagged attempt 41791260374 and exact-source security attempt
41791246460 stopped before platform builds: the browser job moved to Ubuntu
26.04.1 and restored the distribution-agnostic browser cache. WebKit then
failed to launch because its cached binary required `libicudata.so.74`, while
that image installed ICU 78. All 33 WebKit cases failed at browser launch;
69 Chromium/Firefox cases passed. Both complete logs remain retained. The
shared browser job is now pinned to the source-qualified Ubuntu 24.04 image,
and its cache key includes that distribution to prevent cross-distribution
reuse. All browser suites remain mandatory. Only CI policy and this record
change; application, native and web source remain identical to qualified
`a70d15f0`. At correction time the failed tag had no release or public assets. It was corrected using its exact old-object lease, retaining the failed source/run evidence. The resulting published 1.3 tag is immutable. Published 1.2.0 remains untouched.

## Final public publication: 4 November 2026

[Flow 1.3.0](https://github.com/gnbk21/TorrServer-LT-Flow/releases/tag/MatriX.148.Flow-v1.3.0)
is public, stable and Latest, with immutable binary source
`dd7640ad6b59adcc4bfafd811bfd63e9f75dfd06`. All eight platforms and 35
assets are published. Exact-source CodeQL, every required tagged native and
distribution role, all 34 signed payload digests, eight ZIP contents and 13 Go
binary identities were independently checked. The downloaded Windows package
passed 27 byte-checked ranges and combined subtitle/Recent/monitoring/lifetime
integration, plus desktop/mobile embedded-UI checks in separate disposable state.
The [publication record](../../RELEASE_1_3_0_VERIFICATION.md) links actual runs,
checksums, limitations and the anonymously verified three-architecture container
index. No private installation/configuration was replaced or uploaded.

The actual tagged Linux artifact was compared with immutable 1.2.0 after the
native runner migration: 80 trials, 50.4 billion verified video bytes, 320 proven
cold reads, zero native failed bytes and no new timeouts. Four reviewed flags
remain: ordinary-seek p95 in mixed-peer/Adaptive and outage/Legacy, and median
per-trial cold-seek p95 increases of 448.46 ms and 962.58 ms respectively.
Forced-outage delivery deficits occurred in both versions. The final cohort had
no RSS threshold flag; earlier cohorts' approximately 152 MiB/16.6% extra median
peak RSS and other latency flags remain retained. Their exact causes are not
established or called fixed. All 122 tagged high-bitrate trials pass; both
five-repeat straggler matrices have no additional threshold flag. No universal
performance improvement or decoded-player smoothness is claimed.

## Final scope reconciliation

This is a reconciliation against the complete owner specification, not a new
scope. Implementation and controlled acceptance are distinct from publication.

| Requirement group | Production integration and verification |
|---|---|
| Baseline and parity | Immutable published 1.2.0 source/assets; receipts, screenshot and toolchain records; the production parity inventory above includes advanced integrations, storage, pairing, backups, preparation, reuse and diagnostics. No preview sample data or scripting is shipped. |
| Expressive interface | Generated semantic tokens and local prepaint bootstrap; all four destinations, adaptive navigation, sheets, command palette, preferences, progressive file search and lazy panels. Token/unit/component checks, 154 ordinary browser scenarios, 102 critical three-engine cases, actual 100/200/400% tab zoom and three lab repeats are recorded above. Initial JS remains within 200 KiB gzip. Physical screen-reader acceptance remains unavailable. |
| Playback observations | Existing asynchronous native sampling and bounded cache projection, eight windows/256 pieces/512 peers; cached verification, requests, supply, required index and frontiers remain separate. Storage and coverage tests reject promotion of unverified blocks. Metadata-only integration checks establish no probe/download/session extension. Cached compatibility facts, internal browser advice and explicit conversion retain direct playback as the first choice. |
| Search and release cards | Advertised identifiers/year/episode planning, 15-minute/128-entry capability cache, immediate cold text query, one fallback and existing global admission/cancellation. Bounded redacted endpoint history distinguishes aggregate sources. Planner/cancellation/privacy tests and browser workflows cover manual filters, unknown values, filename-derived claims and identity-only source grouping. |
| Subtitles and handoff | Metadata-only exact/episode matching and ambiguity, at most 100 candidates; 4 MiB input/8 MiB output, two global/one per-torrent fetches, ten-second deadline, full-piece auxiliary admission and foreground/pressure cancellation. Encoding, malformed-input, cancellation and response ownership tests pass. Signed selected aliases preserve old video-only tokens; original-byte, HEAD, scope, v2/hybrid and one-based ID checks are included. Physical sibling discovery remains a disclosed field check. |
| Recent and positions | Separate bounded database metadata (200 files/30 days), disable/remove/clear, real non-probe delivery, session debounce and removed/expired cleanup. Legacy Viewed and TrackTimecode retain compatibility; provenance, explicit completion and actual internal-player reports are tested. Saved-position intents use integer milliseconds without claiming external return telemetry. Probe, auxiliary, warmup and preparation work do not become playback history. |
| Monitoring and security | Official pinned Prometheus client, disabled by default, existing listener/authentication/WAF and direct socket-peer policy. Fixed-label cached aggregates, monotonic counters and units are tested, including scoped IPv6 and spoofed forwarded headers. No identity labels, new listener, native scans, downloads or unrelated diagnostic enablement. New JSON/error contracts are additive/versioned; old clients/configuration and optional-field fallback are retained. |
| Release and measurements | Five rotated runs per profile/scenario, exact media/index/cancellation/multi-reader fixtures and observer/metrics/subtitle trials; every raw failure/flag retained. Measured latency/RSS costs are disclosed, with no universal performance claim. All eight runtime targets and the corrected 80-trial comparison pass. Exact tagged source `dd7640ad` passed full platform/security/package/provenance gates and isolated downloaded-package runtime/UI verification before public publication. The actual tagged-binary 80-trial comparison and all 122 high-bitrate trials pass; four reviewed latency flags remain disclosed. |

No profile, experimental default, metadata-cache consent, authentication,
trusted origin, media quality, torrent identity or position-tracking preference
was changed. No new engine, paid provider, companion app, automatic replacement,
compulsory preparation or default two-hour test was added. The owner declined
further private-installation backup investigation; that installation is untouched.
The controlled rollback fixture passed, but it is not a backup of private state.

## Security and compatibility review

New management endpoints inherit the existing authenticated/origin/rate-limited
groups. Subtitle aliases validate signed scope against metadata before activation;
old tokens grant no sidecar authority. Auxiliary reads have complete-piece
admission, deadline/pressure cancellation and private responses. Metrics determine
the socket peer directly, use fixed labels and read cached aggregates. Recent is
bounded shared local metadata; legacy marks are not completion evidence. No
trusted origin, scheduling default, privacy consent or TrackTimecode value is
changed. Historical alert dispositions do not authorize dismissing new findings.

The 2 November Go vulnerability scan found zero affected symbols or imported
packages. It also reports module-only
[GO-2026-5932](https://pkg.go.dev/vuln/GO-2026-5932), covering the unmaintained
`golang.org/x/crypto/openpgp` packages (no fixed version). Flow does not import
those packages; it retains `x/crypto` for other dependencies. The full scanner
output is preserved in `_out/flow13/govulncheck-verbose.log`. This is a scoped
reachability result, not a claim that Flow is vulnerability-free.
