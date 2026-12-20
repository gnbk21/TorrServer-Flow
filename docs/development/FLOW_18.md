# Flow 1.8.0 · Library and continuity

**Development plan.** Baseline [MatriX.152.Flow-v1.7.0](https://github.com/gnbk21/TorrServer-Flow/releases/tag/MatriX.152.Flow-v1.7.0) at `c0c12da2`. Target stable Server 1.8.0 alongside a separately signed Flow Player 0.2.x GitHub preview. Keep 1.7 clients usable throughout.

**First proof.** Pause a film on a paired phone at 42:17. Close the app, restart the server, then open the same profile on a PC. Resume must reopen the same file at 2,537,000 ms. Seek back to 37:00 and confirm the new position. Restore Wi-Fi on the phone. The PC must still show 2,220,000 ms until actual playback advances. Repeat with two episodes in one torrent and two profiles behind one address.

## Status and next patch

- [x] Draft the [first API slice](continuity/openapi.json) and [11-event sequence](continuity/pause-rewind.json). Implement [isolated decision rules](../../server/continuity/policy.go) and wire fixture tests into verification.
- [ ] **Next patch** — implement a per-profile store and session registry. First exercise them with a temporary directory and fake clock. Prove restart, stale writer, atomic failure, disabled tracking, manual correction and simultaneous requests before registering HTTP handlers.
- [ ] Expose the authenticated endpoints behind an explicit capability. Connect two browser tabs in independent contexts. Prove the first scenario before enrolling Android.
- [ ] Complete device authorization, native reporting, library and release gates below.

The current server only implements the capabilities operation in this draft. Existing caption and handoff routes remain available outside this slice. The pure policy has no persistence, routes or player hooks. Keep the runtime version and advertised features unchanged until their paths work.

## Delivery order

| Stage | Work and dependency | Evidence to finish |
| --- | --- | --- |
| 1 · Durable state | Build on the policy. Key bookmarks by server, authenticated profile, canonical hash and one-based index. Separate organization and progress revisions. | Restart reads the exact confirmed value. A full disk, crash or competing write leaves a recoverable committed revision. Switching accounts reveals no previous viewer data. |
| 2 · Web continuity | Add the draft routes after stage 1. Adapt the player in [VideoPlayer.tsx](../../web/src/components/torrent/VideoPlayer.tsx) and keep [legacy views](../../server/web/api/profiles.go) compatible. | Two real browser contexts pass the first proof. Direct, remux, audio changes and GStreamer use original-media time. A failed seek keeps the prior bookmark. |
| 3 · Trust and devices | Extend the contract with pair, claim, approve, list and revoke. Keep [reachability checks](../../server/web/api/pairing_test.go) independent. Build Devices UI and scoped credentials before native writes. | Race two claims. Only one succeeds. Revoke during playback and test renewal, cached writes, expired codes and a different server at the old IP. |
| 4 · Personal library | After stage 1, define paginated library, files, continue and next queries. Read inactive metadata without starting torrents. Build grouping, queue, corrections and history. | A film, multi-season show, absolute-numbered anime, combined episode and alternate cut all resume the correct file. Disabling grouping or undoing a merge restores the original views. |
| 5 · Player preview | After stages 2–4, connect the dedicated Just Player Pro fork, keep standalone playback and integrate saved captions and source selection. | Media3 and mpv each pass the first proof on a phone. Test concurrent reconnects, device sleep, expiry, app termination and engine switches. |
| 6 · Release | Complete rollback rehearsal, migration, privacy, performance, accessibility and security checks. Freeze the server contract at the tested commit. | Independent signed packages, checksums, provenance, compatibility matrix, upgrade and rollback notes. Release the app only in its preview channel. |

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

The Node checks validate JSON schemas and fixture references. The Go tests replay decisions in memory. Neither establishes storage, HTTP, device or release readiness.
