# TorrServer-Flow 1.9.0

Flow 1.9 connects a shared library to individual screens. Existing browser and TorrServer clients can continue to use the server without installing a companion.

## Watching on another device

- Pair a Player through **Connect phone → Flow Player devices**. Check the device identifier and approve only the permissions you want. Revoke an individual device from the same page.
- Browse by collection or viewing state, reorder the queue and edit favorites. Changes use profile revisions to protect edits made elsewhere.
- Transfer an eligible playback session between two paired Players. A receiving screen must accept the transfer and report the expected file and position before taking over progress. Remote commands require separate permission.
- Save eligible files for offline viewing with chunk verification and a snapshot of the selected subtitle timing. Newly enrolled downloads can send a progress checkpoint when the device reconnects. Conflicts keep the server position until reviewed. Revoking access cannot erase a local copy.
- The browser and QR player pickers can target the [public Flow Player preview](https://github.com/gnbk21/Flow-Player/releases). The server packages do not include an Android player. Existing Just Player, Just Player Pro and VLC options remain available.

## Library and playback

- The Overview shelf limits responses to six recent titles and provides a shortcut to the full Library. Mobile browsing uses a horizontal shelf. Missing covers use local artwork by category.
- Improved matching for external subtitles, timing corrections from a chosen point, selected-file diagnostics, import review and playback recovery.
- Updated Lampa integration and device capability checks. Application-origin approval and server authentication remain separate.

## Upgrade and rollback

Back up the stopped server’s full state directory, executable and launch options. Keep the backup private. Choose the package for your operating system and architecture, preserve your state path, authentication and port, then check the version, library, playback and profiles. For rollback stop the new server and restore the old executable and matching backup together. Never share one writable state directory between running versions.

Use a trusted network for HTTP. Short-lived links and pairing codes are sensitive. Remembering a device across restarts requires a separately configured trusted HTTPS connection. The version prefix remains MatriX.152 with selected upstream maintenance changes.

## Verification limits

Automation exercises the API, two profiles, conflict handling, transfer acknowledgement, revocation, restart and isolated upgrade and rollback. Physical Android, Android TV, Cast, Lampa, VPN handover, live providers, assistive technology and multi-hour playback were not verified for this release. Phone-to-phone transfer uses the companion in the foreground. No independent Android torrent engine is included.
