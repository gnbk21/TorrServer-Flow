# Flow 1.6 personal preview 4

## Changes for operators

Keep the management interface authenticated on a LAN. Use the direct loopback dashboard on the host PC to change disk paths, TLS files, search endpoints, tracker URLs or TMDB settings, and to test search endpoints. A proxied connection is remote. If a reverse proxy connects over loopback, configure it to set an accurate Forwarded, X-Forwarded-For or X-Real-IP header on every request. A proxy that omits all three can appear local to the server. Keep untrusted software off the server account.

Upload a .torrent file through the browser. Only the host CLI can submit a local file path. The MSX browser no longer chooses directories. To share files through MSX, set FLOW_MSX_MEDIA_ROOT to an absolute, dedicated media directory before starting Flow. Everything under that directory is intended for sharing. Keep keys, state, backups and unrelated files outside it. The old web-selected link is ignored.

LAN torrent imports and the MSX proxy require the host to set FLOW_ALLOWED_LAN_ORIGINS to a comma-separated list of exact HTTP or HTTPS origins, including the intended port. Leave this unset when unused. LAN imports also require PublicTorrentImportsOnly to be off. MSX LAN proxy access also requires MSXAllowLAN. This host setting is separate from the browser origin list for Lampa. Restart after changing process environment variables.

## Code scanning review

These dispositions refer to the original develop findings at d6a39adc. They describe local code changes and remaining trust assumptions. The preview does not dismiss any GitHub alert. A fresh scan is required on the target branch.

| Alerts | Treatment |
| --- | --- |
| #41, #42, #47 | Only a direct local manager may change JacRed and Torznab endpoints or run their connection tests. The host remains responsible for approved services. |
| #43, #48 | LAN requests require host origin grants and feature settings. MSX restricts forwarded requests and redirects. Network policy also applies at connection time. |
| #44, #45, #46 | Restrict configuration of artwork and tracker destinations to local management. Retain existing destination and image validation. |
| #49 | Likely false positive on the reported trace. The field writer in token packing targets an in-memory zlib stream. TestStreamMetadataTokenEncoding verifies compressed bytes, a base62 transport and lossless recovery. Keep media response type and nosniff safeguards. The generic HTTP recorder must preserve binary range responses. |
| #50, #53 | Only a local manager can change the storage root. Existing storage confinement still applies. |
| #51 | Check file identity and regular-file status on the opened handle before tightening permissions. |
| #52 | Reject local filesystem sources at the web parser boundary. Keep uploads and the host CLI. |
| #54, #55 | Replace web-selected MSX folders with the host root and os.OpenRoot. Serve files within that root with a sandbox policy. |
| #56 | Limit TLS path changes to local management. Return only a parsed, re-encoded public certificate from bounded input. |
| #57, #58, #59, #60 | Check generated certificate paths and file types. Restrict custom certificate reads to bounded regular files. |

See the CodeQL guidance on [outbound requests](https://codeql.github.com/codeql-query-help/go/go-request-forgery/), [file paths](https://codeql.github.com/codeql-query-help/go/go-path-injection/) and [reflected content](https://codeql.github.com/codeql-query-help/go/go-reflected-xss/).

## Playback privacy

A handoff URL authorizes anyone who holds it to request the selected media and any attached subtitle until expiry, revocation or restart. The dashboard lists only the current profile's link metadata. Revocation cancels active requests and denies new ones. Already buffered media may continue playing. A delivery timestamp indicates data transfer, not that a user watched the video.

External artwork lookup uses the [TVmaze API](https://www.tvmaze.com/api) when enabled on the device. It sends a cleaned series title for missing artwork. Chromecast loads the [Google Web Sender](https://developers.google.com/cast/docs/web_sender/integrate) on demand. Cast receivers must be able to reach the playback address. The offline shell uses a static asset allowlist. Library data, credentials, playback grants and videos are excluded from the offline asset list.
