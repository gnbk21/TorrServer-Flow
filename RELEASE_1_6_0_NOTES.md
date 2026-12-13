# Flow 1.6.0 · release candidate notes

## Appearance and About Flow

Open **Appearance** in the header or the phone's three-dot menu. Choose Studio, Aurora or Minimal independently of light, dark, system or AMOLED mode. Nine palettes, a custom RGB picker and a six-digit hex field are available. Your existing palette is retained.

**Aurora** blends the current palette into a gradient background and translucent panels. In Appearance, set Glass effects to System to respect reduced transparency, On to request blur, or Off for opaque surfaces. Blur is limited to the narrow navigation bars. AMOLED, reduced motion, increased contrast, short windows and unsupported browsers use opaque navigation. **Minimal** uses a neutral Fluent-inspired layout with Segoe where available, accent marks for navigation and tabs, and 44 px touch targets for primary controls. Both skins keep the same player and library settings.

**Follow device color** is the default for new browser profiles. On the Windows host, open Flow through 127.0.0.1 or localhost to follow the Windows accent. The server reads the current user's DWM accent locally for loopback requests. Other devices use their own browser's CSS AccentColor if provided. A browser may expose a generic value or hide the system color, including Android Monet. In that case choose **Wallpaper** to sample a local image or enter a color manually. Flow retains the color in this browser. Sampling a new wallpaper requires selecting it again.

Click the Flow logo, the footer link or the quick action to open **About Flow**. It shows the running server version, the difference between Local and LAN, credits, project links and dependency notices.

## Library and playback

Open **Details** from a library card. A single feature gets one main action and a separate extras list. A series adds episode search, season selection, the first unwatched episode and a filter to hide completed items. Mixed collections keep independent items together without advancing from one film to another. Classification uses filenames and folders. Files / Play remains available for unusual names, disc layouts and alternate cuts.

Resume uses the selected profile. The elapsed time can appear without a percentage when the full duration is unknown. A browser remux can reset its clock, so Flow takes the total duration from direct playback. Players outside Flow may accept the saved start position without reporting subsequent progress.

Season edits require confirmation. Marking a selection unwatched clears those positions. In the player, set opening and credit timestamps in seconds to enable the skip buttons. The intro button seeks to the end of the opening. The credits button advances to the next episode. Set times to zero to disable them.

**Automatic artwork** is off by default. Existing posters take precedence. Series lookup sends a cleaned title to TVmaze. Film lookup separately requires a configured TMDB account. Matching depends on title and release year. Online captions remain optional.

## Captions

In **Subtitles**, choose the preview action to read a candidate before applying it. A saved language and subtitle group can follow the series across different track numbers. Confirm the selected subtitle before sending it to another device. External players control how they display tracks.

For a scene with dialogue, use **Auto-sync subtitles** in the browser player. The server samples up to 90 seconds of audio locally with FFmpeg and compares it with cue intervals. The match value measures correlation, not probability. Flow rejects ambiguous samples and can retain up to 500 timing corrections per profile. Compare another scene at least two minutes away to check for drift. A change of at least 0.6 seconds raises a warning and keeps the previous saved offset. This is a fixed correction, not continuous retiming.

## Devices and offline use

Choose **Play on phone** and scan the QR. Each invitation is independent. **Overview → Recent handoffs** lists link status, expiry and the reported device family when known. Device names can be absent or inaccurate. Delivery means the server sent video bytes. It does not establish decoding or viewing progress.

A link starts with the configured lifetime. The issuing profile may extend it before expiry. Optional renewal during media delivery keeps a link valid while the server writes video. The hard limit is 24 hours from issue, including explicit renewals. Do not share a renewable link with an untrusted recipient. Revocation or server restart ends the grant, including associated subtitle requests. Already buffered video may continue playing briefly.

Use Chrome on localhost or trusted HTTPS for Cast. The receiver needs a reachable address and compatible codecs. The Google sender library loads on demand. Android TV uses the TV browser view at `/#/tv` with arrows, Select and Back. No native TV application is bundled.

The installable app keeps static interface assets offline. Login, library and playback require the server. Close other Flow tabs and finish playback before applying an update from Overview. A normal HTTP LAN origin may not qualify for installation.

## Upgrade and rollback

1. Stop the old server cleanly. Keep a private backup of the entire state directory plus the old binary and its launch configuration.
2. Stage the candidate separately. Test on a copy of the state using a separate port. Never run two processes against one writable state directory. Keep your existing account database private.
3. Review the [host controls and migration notes](docs/security/FLOW_1_6_PREVIEW_4.md). Local file imports from the web must use upload. Configuring disk paths, TLS and service endpoints requires direct local management. MSX file sharing and private network destinations require explicit host configuration.
4. Verify the library, playback, network binding, auth and bookmarks on the candidate. Older clients retain their shared viewing records. Individual profiles are separate.
5. To roll back, stop the candidate and restore the old executable, launch configuration and the matching backup. Save new profile files separately before restoring. If an older shell remains visible, close stale tabs and unregister the service worker for that origin.

## Qualification before stable publication

The release record is pending. Keep the historical qualification separate from current evidence. Run native builds for each supported platform, installer and package verification, dependency inventories, SBOM and provenance checks on the actual candidate. Review current CodeQL findings and record the decision on each. Complete the physical device, accessibility and endurance checks below or explicitly document any agreed scope change.

- Play a film beyond two hours with seeking, a pause, a connection change and a resume. Inspect CPU, memory, disk and stalled playback. Verify both expiry and revocation with short-lived links.
- Play a TV series via QR using a real Android phone, Just Player Pro, external captions and the next episode. Test Lampa authentication and the approved application origin on the LAN.
- Check two independent receivers for one file. Renew one, revoke the other and confirm the first still plays. Test a physical Cast receiver, disconnect and reconnect, remote navigation on TV and sleep/wake on Windows.
- Verify consent, matches and failure handling with configured artwork and caption providers. Check subtitle timing against dialogue in multiple scenes and test a screen reader.

After qualification, record a passing entry with `tag`, full `source_commit` and `status` equal to `passed` in RELEASE_ACCEPTANCE.json. The approval commit must change that file alone and directly follow the qualified revision. Set the target and publication policy to the actual tag, record explicit authorization and clear outstanding work only after reconciliation. The release workflow checks for a successful Flow CodeQL run on the approval commit. It stages the 1.6.0 package as a draft. Review exact-tag artifacts before publishing.

References include the [Google Web Sender guide](https://developers.google.com/cast/docs/web_sender/integrate), [TVmaze API](https://www.tvmaze.com/api) and [service worker activation documentation](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerGlobalScope/skipWaiting).
