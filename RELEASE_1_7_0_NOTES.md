# Flow 1.7.0

## Watch with the same subtitles on your PC and phone

- In **Files / Play → Subtitles**, choose a track or import a supported subtitle file. Use **Save and use on all devices** to store a normalized WebVTT copy for that file in your Flow profile. Applying a track temporarily leaves the saved choice alone. Concurrent edits use revision checks.
- Online search is optional. Configure SubDL or OpenSubtitles on the server, select your preferred language independently of the interface, then enable automatic lookup. A lookup shares the search terms with the provider and downloads may use quota. Successful small responses can be reused in memory for two minutes within the same profile and provider credentials.
- Matching checks the work, language, season, episode range, film year and edition when available. Flow can use an explicit range in a season folder to try alternate numbering. It inspects individual supported archive members and offers uncertain matches for review. Dub-only, forced and commentary captions are excluded from automatic dialogue matching when labeled.
- For captions that become early after an opening or edit, set a positive delay from the first affected scene. Earlier lines keep their original timing. Reference tracks can help estimate timing changes. Review the result if releases differ. Manual timing supports one boundary per timing key.
- Make a **new** phone link after changing the selection or timing. The attached captions share the video grant's expiration and revocation. Revoke obsolete links in handoff history. Anyone with a valid link can use it. Stock Just Player Pro receives the attached track through the Android launch intent. Keep the subtitle download as a fallback for players that ignore it. An external launch can require another tap after preparation.

## Library and Settings

- Overview, Library, TV and Details share artwork resolution. Valid posters take priority. Optional TVmaze series and TMDB movie lookup use a separate consent setting. Ambiguous collections can still need a manual choice. Large episode lists prepare playback links on demand.
- Settings uses theme-aware switches, including advanced fields, storage, access rules and GStreamer. Press Space to toggle a focused switch. Edited fields have a compact Undo action. Existing save and restart requirements still apply.
- This release is for Flow Server. It includes no new Android application. Browser handoff cannot confirm the exact position watched in an external player.

## Upgrade and rollback

Stop the server and back up the entire state directory, including profiles, saved captions, provider secrets and login data. Protect that backup. Extract the package for your platform into a new directory and keep your existing launcher options, port and data path. Run only one process against that state. Reload open tabs after updating. To roll back, stop 1.7.0 and restore the previous executable and its matching backup. Preserve any newer state separately.

## Field checks

Physical Android, Lampa, Just Player Pro, TV and Cast receivers, live provider results and quota behavior, manual dialogue sync, screen readers, sleep and network transitions and multi-hour playback remain unverified. Automated tests use fixtures. Optional online identity assistance, persistent rejection rules and a multi-cut manual editor remain outside this build. Use trusted networks and authentication for management access.
