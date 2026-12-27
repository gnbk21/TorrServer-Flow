# Flow 1.8.0 · Library and continuity

**Development plan.** Baseline [MatriX.152.Flow-v1.7.0](https://github.com/gnbk21/TorrServer-Flow/releases/tag/MatriX.152.Flow-v1.7.0) at `c0c12da2`. Server 1.8.0 ships independently. Flow Player remains private pending separate qualification and signing. See the [release scope](../../RELEASE_1_8_0_NOTES.md). Keep 1.7 clients usable throughout.

**First proof.** Pause a film on a paired phone at 42:17. Close the app, restart the server, then open the same profile on a PC. Resume must reopen the same file at 2,537,000 ms. Seek back to 37:00 and confirm the new position. Restore Wi-Fi on the phone. The PC must still show 2,220,000 ms until actual playback advances. Repeat with two episodes in one torrent and two profiles behind one address.

## Local preview status

- [x] Isolated policy, atomic per-profile store, single-use device approval, scoped grants, revocation, paginated routes and legacy bookmark projection.
- [x] Reproduce restart at 42:17, rewind to 37:00, reject a stale update. Two real Chrome contexts exercised the HTTP contract with a simulated device and two authenticated profiles. No Android hardware was used.
- [x] Extend player, phone and Cast grants on successful video delivery only. Fixed shares, explicit opt-out, inactivity, revocation and the absolute 24-hour ceiling still apply.
- [ ] Qualify the native preview on physical devices. Complete protected persistent pairing, session continuity across engine changes, offline persistence and the remaining library and release checks below.

Use [the contract](continuity/openapi.json), [event examples](continuity/pause-rewind.json), [the integration harness](../../build/continuity_check.py) and [the playback deadline regression](../../build/active_lease_check.py). Both Python checks accept a path to a Windows server executable and own their loopback fixtures. The first requires Chrome or Playwright Chromium and installed web dependencies. The deadline test uses a 30-second clock and also supports --baseline with the unpatched server.

## Delivery order

| Stage | Work and dependency | Evidence to finish |
| --- | --- | --- |
| 1 · Durable state | Build on the policy. Key bookmarks by server, authenticated profile, canonical hash and one-based index. Separate organization and progress revisions. | Restart reads the exact confirmed value. A full disk, crash or competing write leaves a recoverable committed revision. Switching accounts reveals no previous viewer data. |
| 2 · Web continuity | Add the draft routes after stage 1. Adapt the player in [VideoPlayer.tsx](../../web/src/components/torrent/VideoPlayer.tsx) and keep [legacy views](../../server/web/api/profiles.go) compatible. | Two real browser contexts pass the first proof. Direct, remux, audio changes and GStreamer use original-media time. A failed seek keeps the prior bookmark. |
| 3 · Trust and devices | Extend the contract with pair, claim, approve, list and revoke. Keep [reachability checks](../../server/web/api/pairing_test.go) independent. Build Devices UI and scoped credentials before native writes. | Race two claims. Only one succeeds. Revoke during playback and test renewal, cached writes, expired codes and a different server at the old IP. |
| 4 · Personal library | After stage 1, define paginated library, files, continue and next queries. Read inactive metadata without starting torrents. Build grouping, queue, corrections and history. | A film, multi-season show, absolute-numbered anime, combined episode and alternate cut all resume the correct file. Disabling grouping or undoing a merge restores the original views. |
| 5 · Player preview | After stages 2–4, connect the dedicated Just Player Pro fork, keep standalone playback and integrate saved captions and source selection. | Media3 and mpv each pass the first proof on a phone. Test concurrent reconnects, device sleep, expiry, app termination and engine switches. |
| 5B · Streaming reliability | Start controlled baseline tests alongside stage 1. Improve the existing engine independently of paired playback. Test the combined changes before stage 6. | Compare stalls, recovery, overhead and tracker behavior with 1.7.0 under identical conditions. |
| 6 · Release | Complete rollback rehearsal, migration, privacy, performance, accessibility and security checks. Freeze the server contract at the tested commit. | Independent signed packages, checksums, provenance, compatibility matrix, upgrade and rollback notes. Release the app only in its preview channel. |

## Streaming reliability

**Goal.** Keep the next part of the selected file playable when peers deliver data unevenly. A full cache can contain gaps. A high advertised seed count, a fast download burst or a failed tracker alone cannot establish playback health. Use contiguous playable bytes at the current request, measured consumption and actual server read stalls. Label estimated seconds as unknown when the rate is unreliable. Never turn delivery metrics into watched progress.

1. **Piece prioritization.** Extend the [existing reader priorities](../../server/torr/storage/torrstor/cache.go) and [deadline rules](../../server/flow/deadline.go). Keep blocked reads first. When later pieces arrive ahead of a gap, prioritize its missing blocks using fresh supplier counts, request age and time until needed. Bound retries and duplicate traffic. Retire obsolete requests after a seek without displacing another viewer's active range. Fall back to the current ordering on stale or missing evidence. Verify piece integrity before counting recovered data.
2. **Adaptive prefetching.** Extend [startup](../../server/torr/preload.go), [delivery estimates](../../server/flow/delivery.go) and the [shared cache budget](../../server/torr/storage/torrstor/resources.go). Distinguish first play, resume at a nonzero offset, seek and sustained viewing. Increase the forward reserve after repeated waits or measured delivery variation, then reduce it gradually after recovery. Use separate thresholds for growth and shrinkage. Respect per-file capacity, aggregate RAM, memory pressure and foreground readers. Suspend speculative next-episode work first. Never interpret a full buffer, pause, idle reader or probe as a network outage.
3. **Tracker health.** Extend [tracker diagnostics](../../server/torr/tracker_diagnostics.go) with last success, consecutive failures, retry timing when available, and peer counts by protocol. Distinguish timeouts, DNS, TLS and other errors. Respect tracker tiers, minimum announce intervals, native backoff and private-torrent restrictions. Avoid retry storms after a network change. Never add public trackers automatically or expose passkeys. Show discovery failures separately from connected seeders, useful senders and suppliers of the blocking piece. Explain when discovery is degraded but the stream is healthy.

**Acceptance and rollback**

- Replay deterministic fixtures for a delayed piece with plentiful peers, a single slow supplier, an absent piece, a corrupt piece, variable bitrate, repeated seeks, two competing viewers and constrained memory. Exercise cold and warm starts, range resumes and a full cache with a gap. Include an ordinary low-bitrate control.
- Run at least five paired trials per scenario against stable 1.7.0 with the same content, cache, peer limits and network schedule. Test each change alone, then together. Record time to first byte, p95 piece wait, time to recover after a seek, stalled seconds per playback hour, minimum contiguous buffer, redundant bytes, peak RAM and CPU. Record player stalls separately from server waits.
- Require lower median stalled time in the reproducible gap and burst cases, no new stalls in the healthy control, and no starvation or unbounded duplicate requests. Review startup latency and resource tradeoffs before enabling defaults. Keep independent fallback switches and preserve existing user tuning.
- Simulate partial and total tracker failure, recovery, network changes and private torrents. Check cooldowns, bounded event history, credential redaction and correct health labels even when peer delivery continues. Verify the dashboard on mobile and desktop in all seven locales. Keep live swarm observations separate from controlled benchmarks.

## Contract and state invariants

1. **Authority.** Authenticate each operation before returning session or progress information. Derive identity, device and source server-side. Validate the request schema, ownership, expiry, current permissions, file and enabled tracking before calling the policy. Guest playback grants cannot list a library, pair a device or write progress. Never fall back to anonymous access on an invalid device credential.
2. **Ownership.** Opening a session reserves a file and snapshots its revision. Only confirmed playing may take ownership. Commit the writer, last accepted payload and sequence, bookmark, completion transition and revision atomically under the profile lock. Retire the previous writer. A new reservation after a conflict requires a fresh read and explicit playback intent. Renewal and switching engines preserve the session and sequence. Closing is idempotent.
3. **Ordering.** An identical retry of the latest accepted event returns duplicate. Older or changed events return stale. A manual correction increments the revision, clears the writer and records an override revision even for resets. Keep the tombstone across restarts. Never automatically attach a fresh revision to an obsolete event. On conflict fetch current state and give the viewer a choice if two intentional edits diverged.
4. **Playback.** Report confirmed playing, every 15 seconds of active playback, confirmed seeks, pause, end and graceful exit. Stop during buffering. Capture actual settled positions after seeking. Bound and coalesce the offline queue per identity, preserve final events and check authorization and revision before replay. A hard kill can only restore a durable checkpoint. Avoid disk I/O in media callbacks.
5. **Completion.** Accept genuine end or an explicit action. Otherwise require at least 120 seconds of media and ten continuous seconds of confirmed forward playback since the last interruption or seek, inside the final min(5%, 120 seconds) at decision time. A three-hour film enters the window at 2:58:00. No automatic completion for unknown duration or a seek alone. Offer Mark watched, Mark unwatched, Restart, Clear position, Start rewatch and Undo. Preserve prior viewing events.
6. **Privacy and migration.** Preserve TrackTimecode, recent-history settings and token policy. Ask new users to choose. Do not store progress when disabled. Import only attributable legacy records once with consent, converting seconds to integer milliseconds exactly once. Store new data outside replaceable legacy JSON. Never let old-client writes supersede established personal progress. Exercise upgrade and rollback on a consistent copy of the catalog, profiles and settings.
7. **Feature detection.** Read version 1 capabilities. Advertise `sessions` and `progress` only once the handlers work. Set `paired_devices` true only after approval and revocation work. The first OpenAPI example describes 1.7 and the second is proposed. The next revision must cover device grants, manual edits, captions, queue and navigation, with expiry, rate limits, pagination, cancellation and redaction tests.

## Viewer experience

- **Overview → Library → Details.** One primary Resume or Play action per title. Prefer the in-progress file, then an explicit queue entry, then a confident successor. Preserve the next file's bookmark. Never wrap a finished season. Retain filters, scroll and focus. Support filename and episode search, smart collections, reversible bulk actions, edition selector and queue reordering with touch, keyboard and D-pad.
- **Matching editions.** Share the watched badge across confirmed copies of the same cut. Keep remakes, specials, different edits and uncertain matches separate. Never copy a timestamp, caption choice or rewatch across files. Make grouping reversible and provide a way to fix a match. Verify poster fallback in both Overview and Library.
- **Profiles.** Protect profile access with PIN controls and server authorization. Clear client caches on switch. Limit detailed history to 5,000 records and Recently Opened to 200 per profile. Default Continue Watching to 30 days without losing underlying bookmarks. Keep corrections and watched decisions independent of retention.
- **Caption continuity.** Apply saved English choices on web and paired playback. Prefer regular English, allow matching SDH, offer dub captions manually on non-English audio. Send uncertain episodes, packs and editions for review without blocking playback. Test a file whose dialogue needs +8 seconds only after its opening. Preserve earlier cues. Keep native and delivery offsets from applying twice. Retest QR and stock Just Player Pro separately.
- **Unconfirmed launches.** Display Recently Opened separately. An optional estimate starts disabled and requires sustained, attributable file delivery and a reliable bitrate. Exclude probes, preparation, downloads, unstable seeks and uncertain transformations. Offer a dismissible estimate with a configurable 60-second rewind. It cannot write progress, complete, trigger autoplay or synchronize externally.

## Pairing boundary

Use a QR or eight-character code, single atomic claim, dashboard approval and a ten-minute expiry. Limit each profile to three pending requests and 50 devices. Rate-limit attempts. Show device identity, scopes, last activity, session, expiry and revoke. Grant only approved library, playback and progress access. Keep administration, imports, provider credentials and remote control outside device grants. Revoke dependent links, sessions and writes on removal.

Use listener-aware discovery only on reachable interfaces. Suppress advertisements in local-only mode. Advertise no personal information. Verify server identity before credentials. A trusted LAN HTTP session needs an explicit unencrypted-traffic warning and expires after eight hours or server restart, whichever comes first. Require trusted TLS or a verified protected native channel for persistence. Test origin checks, preflight, changed ports, multiple servers, VPN routes and credential expiry.

## Qualification and rollback

- Compare with 1.7 on the same machine and media. Record median and p95 resume latency, request and write counts, memory, idle CPU and stalls with 679 files, 5,000 history events and concurrent viewers. Check stale polling recovery and two-hour playback. Record simulated and physical evidence separately.
- Test seven locales, dark and AMOLED, 200% text, keyboard, screen reader and widths 320, 360, 390, 412, 768, 1024, 1440 and 1920 including landscape. Recheck first-frame dialogs, touch targets, offline shell privacy, clipboard refusal and updates deferred during playback.
- Recheck open CodeQL findings, Windows native parallel-test stability, rejected subtitle matches, multi-cut timing correction and optional metadata assistance. Run provider and physical Lampa, stock Pro, TV and Cast regressions using real devices where available. Record any unresolved checks.
- Rehearse with isolated storage and ports. Stop writers, snapshot state consistently and verify restoration with 1.7. Keep the new store for later recovery. Downgrade server and app independently. Disable new writes on unsupported servers and keep local files, URLs and guest handoff usable.
- Leave public standalone torrent streaming, full Lampa imports, Cast transfer, TV remote control and automatic source switching to 1.9. Stable Player and controlled external tracking remain 2.0 milestones.

## Fast development checks

From the server repository with locked web dependencies installed, run these before the full build.

```powershell
python -B build/test_packages.py
node --test web/scripts/continuity.test.mjs
go -C server test -count=1 ./continuity
go -C server vet ./continuity
```

The Node checks validate JSON schemas and fixture references. The Go tests exercise the policy and temporary profile storage. Run the integration harness for HTTP and restart coverage. Physical playback and release qualification are separate gates.
