const version="dca3d6c5ff87fa03cfeb",assets=["/appearance.js","/assets/About-BZaXOXmL.js","/assets/Add-BHVoExtD.js","/assets/AddTorrentModal-BC2ZjUCU.js","/assets/CacheMap-W30JjmSM.js","/assets/CaptionPanel-i0eeAUKD.js","/assets/CastButton-y680ceyn.js","/assets/Certificates-DBSIQ_eZ.js","/assets/CommandPalette-f7ZbycbY.js","/assets/FlowDiagnosticsDrawer-sVpbpzFq.js","/assets/FlowHealthPanel-DLIfxIb0.js","/assets/FlowHistoricalChart-CjSrpiYh.js","/assets/GstRuntimeStatus-DhOvDWwY.js","/assets/Handoffs-1IkEuHvd.js","/assets/IntegrationSettings-CKraFSbR.js","/assets/LANTest-Dy2Fs-Rr.js","/assets/MaintenancePanel-CHXz4nJe.js","/assets/Modal-DubcvlFf.js","/assets/PhonePairingModal-kvp4P_OK.js","/assets/PlaybackLinks-R1HHHaw1.js","/assets/PosterSearch-BGhXz0V3.js","/assets/ProfilePlayer-Bd_dOFmt.js","/assets/RecentSessions-BvMnXLG4.js","/assets/Series-CKHFzgl2.js","/assets/Series-xI6JOWdc.css","/assets/SessionCard-DPRopNvU.js","/assets/Settings-D-B4EITx.js","/assets/Television-CcjyR7d0.js","/assets/TorrentFilesDialog-4WpogAu6.js","/assets/Torrents-Bb64iWWg.js","/assets/autoCaptions-DKLAo3Sp.js","/assets/certificates-B-YbEUEW.js","/assets/compatibility-B-l16Dxs.js","/assets/diagnostics-BcoZSiar.js","/assets/diagnosticsModule-Dyngjykn.js","/assets/external-link-Covqum9d.js","/assets/hls-_JdHj_0n.js","/assets/index-BhPNI9xK.js","/assets/index-DiY6UCxW.css","/assets/integrations-CITViW3e.js","/assets/mediaBase-obmExxhs.js","/assets/profile-DTK6hGvD.js","/assets/qr-X6WkClJX.js","/assets/resolveArtwork-BXq8cHxs.js","/assets/subtitles-JypW5_6O.js","/assets/tmdb-CFoBVFnG.js","/assets/translation-9SK6pUpW.js","/assets/translation-BX_cncVs.js","/assets/translation-C2f-AKAn.js","/assets/translation-CrPclK-b.js","/assets/translation-CuhchMrK.js","/assets/translation-DquwvFuG.js","/assets/useMutation-BDsnhfZ6.js","/favicon-16x16.png","/favicon-32x32.png","/favicon.ico","/flow-192.svg","/icon.png","/index.html","/logo.png","/manrope-cyrillic-ext.woff2","/manrope-cyrillic.woff2","/manrope-latin-ext.woff2","/manrope-latin.woff2","/site.webmanifest"];
const prefix = "flow-shell-v1-";
const current = prefix + version;
const allowed = new Set(assets);
self.addEventListener("install", (event) =>
  event.waitUntil(
    (async () => {
      const cache = await caches.open(current);
      // Small batches avoid overwhelming the management request limiter.
      for (let i = 0; i < assets.length; i += 6) {
        await Promise.all(
          assets.slice(i, i + 6).map(async (path) => {
            const response = await fetch(path, {
              credentials: "same-origin",
              cache: "reload",
              redirect: "error",
            });
            if (!response.ok || response.type !== "basic")
              throw new Error("Asset unavailable");
            await cache.put(path, response);
          }),
        );
      }
    })(),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(prefix) && key !== current) await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (event) => {
  const request = event.request,
    url = new URL(request.url);
  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.search ||
    request.headers.has("range")
  )
    return;
  const path = url.pathname === "/" ? "/index.html" : url.pathname;
  if (!allowed.has(path)) return;
  // Never substitute an offline page for an authentication rejection.
  event.respondWith(
    (async () => {
      const cache = await caches.open(current);
      if (path === "/index.html") {
        try {
          return await fetch(request);
        } catch {
          return (await cache.match(path)) || Response.error();
        }
      }
      return (await cache.match(path)) || fetch(request);
    })(),
  );
});

// Keep the previous worker serving active tabs until an explicit, safe swap.
self.addEventListener("message", (event) => {
  if (event.origin !== self.location.origin) return;
  if (event.data !== "activate-flow" || !event.source?.id) return;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      if (windows.length !== 1 || windows[0].id !== event.source.id) {
        event.source.postMessage("flow-other-tabs");
        return;
      }
      await self.skipWaiting();
    })(),
  );
});
