# Flow 1.6.1

This maintenance build fixes a hang when adding torrents from Lampa or the web interface. Selecting text in a classic Windows console could block a log write and leave the request waiting until the client disconnected.

## Changes

- A single console worker handles terminal and pipe output in auto, plain and legacy modes. It keeps at most 256 records and 1 MiB of formatted data, including the current write. When either limit is reached, new records are skipped. The console reports the loss when output resumes. Shutdown allows up to 500 ms to drain the queue. File logging retains its existing rotation and write behavior.
- The dashboard reports console writes delayed by two seconds or more. On Windows, press **Esc** in the Flow console to clear a selection. Streaming can continue while the console is blocked. Authenticated `GET /runtime/status` includes optional `console` counters for pending, skipped and failed writes. The counters reset on restart.
- Torrent adds check whether the client disconnected before and after source parsing. Abandoned requests return `ADD_CANCELED` when a response can still be delivered. This avoids starting a new session for a canceled lookup.
- The dashboard, header and search distinguish a missing network address from a pending tracker reply. A reachable server can be waiting for tracker traffic while idle.
- Phone setup derives its example port and protocol from the active address. An address change clears old clipboard feedback. QR images follow the current address or playback grant. Failed QR generation leaves a selectable URL. Phone handoff no longer offers the PC stream URL while the phone link is unavailable.
- The HTTP clipboard fallback selects text inside the current dialog and restores focus without scrolling. New messages are translated in all seven interface languages.
- Subtitle providers receive the running Flow build version. Saved timing changes are applied by delay and confidence, without resetting a manual adjustment merely because the profile object was refreshed.

## Web interface

- Use the arrow keys, Home and End to move between destinations. Enter opens the focused page. Selecting the current destination again returns to the top without another history entry on unfiltered pages. Series pages keep Library highlighted.
- Hovering or focusing a destination briefly prepares its interface. Touch interactions and connections that report data saver or 2G skip hover preloading.
- The dashboard uses a compact recent-playback panel, a labeled connection indicator and an interactive play illustration. Motion stops after the opening animation and follows the system and Flow reduced-motion preferences.
- The desktop rail scrolls on short displays. The bottom bar keeps touch targets accessible while reserving more space for media.

## Dependency and testing changes

- Updated the Go module graph, DLNA logging adapter, web dependencies, browser engines and pinned CI actions. The web build uses Node 26.14.0. TypeScript stays on 6.0.3 for compatibility with typescript-eslint.
- Linux and Android keep 32-bit ARM support with go-fuse 2.11.0. The 2.12.x releases fail to compile on ARMv7. Branch checks now catch this before the full native builds.
- Boost 1.93.0 is checked against its archive SHA-256 before extraction. The native build retains libtorrent 2.1.3 and OpenSSL 3.5.10 LTS.
- The optional experimental Flow player patch now targets Just Player v0.220 with Media3 1.12.0-beta01 and requires Android 7 or later. This does not replace Just Player Pro or change its launch target.
- Use `./build/Verify-Flow.ps1 -Scope Patch -Base master` for local feedback. Both browser suites run concurrently before the performance lab. Linux-only tests can start before other platforms finish compiling. Stable publishing still requires full verification.

## Verification

Run `python build/console_stall.py --executable <path>` for unread-pipe testing. On Windows with a classic console host, repeat with `--windows-selection resume` and `--windows-selection shutdown`. The test creates its own server, local tracker and peer, downloads generated data and compares a 64 KiB range while output is blocked. The Windows selection options use the console host's Select All command in the fixture's hidden window.

Field checks still pending include physical Android and Lampa playback, external players, Cast and Android TV receivers, sleep and network changes, multi-hour playback, screen-reader use, live artwork and subtitles, and manual dialogue timing. This update introduces no required configuration or port change.
