# Flow Server 1.8.0

### Resume on another screen

- Sign in to the same profile on both devices. Play a film in the web player, pause it and reopen it from the library. Flow saves the position for that specific file across server restarts. A newer rewind takes priority over a late update from another tab. If two sessions disagree, choose **Take over** on the screen you want to keep using.
- Look under **Connect phone → Flow Player devices** for optional import of missing personal 1.7 bookmarks. Enable playback position tracking first. Import leaves newer positions alone. Recent history is optional and separate from saved positions.
- Use the series and recent playback controls to restart, rewatch or correct a bookmark. Episode ordering and next-file selection account for combined episodes. Ambiguous files can still require manual selection.
- A premature end with a known runtime keeps the unfinished position. Playback can continue even if a bookmark update fails.

### Keep streams moving

- Large video opens from phone and player links can join the initial buffer fill. Short probes and seeks bypass that wait. Active player and phone links can stay valid while bytes are delivered, subject to inactivity, revocation, restart and an absolute 24-hour limit. Fixed shares keep their expiry. A HEAD request alone cannot renew a link.
- The streaming engine prioritizes gaps near playback when there is evidence another peer can help. It adapts urgent read-ahead after stalls, protects recent data through short reconnects and waits for verified replacements after an integrity failure. A shortage of useful peers can still cause buffering.
- Diagnostics show overlapping requests, cache changes and tracker health. Tracker totals can include the same peers more than once. File delivery alone never establishes a watched position.
- Prepare the first 512 MiB of a large file within your existing disk budget. Only the prepared range is available from that job.
- **Lower bitrate** in the browser offers on-demand 480p and 720p playback for compatible sources with FFmpeg and cached media information. It uses stereo AAC and can fall back to software encoding. Identified HDR and high-bit-depth sources are excluded. The server still needs enough incoming bandwidth for the original file.

### Devices and privacy

The optional device API supports approval, library and file browsing, queue, playback, history and progress. Verify the eight ID characters before approving a device. Use authenticated access on a trusted network. HTTP is unencrypted. Device access lasts up to eight hours or until restart and can be revoked in Flow. A single-file QR link does not pair a device or grant library access.

This release contains the server and web interface. **Flow Player remains private.** External players that do not report progress cannot synchronize their position through a video URL alone. Persistent device pairing, offline sync and automatic switching between different releases of a title are outside this release.

### Upgrade and rollback

1. Stop Flow. Back up the complete state directory, including databases, profiles and credentials, and retain your previous executable. Keep backups private.
2. Verify your platform download against `SHA256SUMS`. Extract the new package separately and use your existing state path, port, network binding and authentication options. Only one instance can own that state.
3. Check `/echo` for `MatriX.152.Flow-v1.8.0`, refresh old browser tabs and issue fresh phone links. Existing 1.7 clients can keep using the legacy routes.
4. To roll back, stop 1.8, preserve the newer state separately, then restore the backup and previous executable together. New viewing activity after the backup will be absent from the restored copy.

### Verification limits

Automated testing uses generated media and simulated clients. Physical Android and TV playback, Cast, Lampa, live subtitle providers, screen readers, hardware encoders and sustained two-hour viewing on public swarms have not been qualified for this release.
