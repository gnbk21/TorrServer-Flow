# Flow 1.6 personal preview

The preview follows the existing web build and native Go toolchain. Build from a checkout with the project's Windows native prerequisites installed. Use an independent state directory and a free port when evaluating against an existing library.

## Rebuild on Windows x64

Run these commands from the repository root in PowerShell. The version override applies to this binary only.

~~~powershell
. ./build/Enter-FlowBuild.ps1
Push-Location web
yarn install --frozen-lockfile
npm run lint
npm test
npm run build
Pop-Location
go run gen_web.go
Push-Location server
go test ./torr ./web/... ./flow ./settings ./remux ./gstreamer/...
go test -tags gst ./gstreamer
go build -ldflags "-s -w -X server/version.Version=MatriX.152.Flow-v1.6.0-preview.1" -o ../TorrServer-preview.exe ./cmd
Pop-Location
python build/studio_playback.py --executable ./TorrServer-preview.exe
~~~

The last command requires FFmpeg, ffprobe and the dependencies for the controlled peer harness. It creates its own disposable server and generated video. It checks a signed stream, decoded frame alignment at a non-keyframe seek, subtitle conversion and an original-media bookmark. It does not access the personal library.

The Playwright tests include studio.spec.ts. Run the production performance spec separately with playwright.lab.config.ts on a quiet machine. Preserve each measurement.json including any missed budgets.

## Data boundaries

- GET /flow/profile reads the authenticated user's shelf. POST accepts revision and library, with 409 for a stale revision. History and bookmark changes merge separately under the same lock. The login maps to a private hashed filename under the server state directory. Authentication disabled selects a local profile.
- The first profile initialization imports existing history in local mode or for the primary account in authenticated mode. The primary account is flow when present, otherwise the first account in lexical order. The web client sends X-Flow-Profile with value 1 to /viewed and /flow/recent. Existing clients keep their shared recording path. Torrent removal still affects everyone.
- GET /flow/presets supplies canonical tuning changes. The UI puts requested changes into an editable draft. Appearance and player choices use browser storage.
- POST /flow/playback-link issues a bounded media grant. The public /watch page consumes the episode descriptor in the URL fragment. Only the signed media route authorizes delivery. Never log a grant, paste private links into reports or expose the server to public networks.
- POST /flow/captions/:action handles status, configure, search, download, import and attach. Only the primary account configures provider keys. Keys live in separate private files under the state directory. Profile and provider files must be treated as sensitive in backups. Attached captions are in memory, bound to the grant, and lost on restart.

## Manual acceptance

Use a trusted private network, an authenticated server and an Android phone. Select an episode and a matching subtitle, scan the phone QR, select the installed player and press Play. Confirm both actual playback and subtitle rendering on the phone. Inspect Lampa's reachability, login and app origin events independently. Only add an origin after verifying the application address. Use two simultaneous clients with a GStreamer-enabled build to check independent tasks. Test provider searches only with an explicitly configured API account.
