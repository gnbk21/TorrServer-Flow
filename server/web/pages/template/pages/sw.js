const version="bf95e027b68f3e726d3f",assets=["/appearance.js","/assets/About-BiiZ6MXf.js","/assets/Add-Cp9uBR71.js","/assets/AddTorrentModal-B4WFYa1_.js","/assets/CacheMap-4Lyqh8xB.js","/assets/CaptionPanel-CBNmYACb.js","/assets/CastButton-DD3g-oWE.js","/assets/Certificates-D12Shwxx.js","/assets/CommandPalette-CKsnPJIQ.js","/assets/FlowDiagnosticsDrawer-dTffE45t.js","/assets/FlowHealthPanel-DjvsgNxX.js","/assets/FlowHistoricalChart-DvfXDXx4.js","/assets/GstRuntimeStatus-DXWrpb2l.js","/assets/Handoffs-CW7jPKqW.js","/assets/IntegrationSettings-Ci6_xdxq.js","/assets/LANTest-CWw8ohX_.js","/assets/MaintenancePanel-DwJP7BJg.js","/assets/Modal-BY0PA3tQ.js","/assets/PhonePairingModal-Bb62-kKO.js","/assets/PlaybackLinks-DSJcVq46.js","/assets/PosterSearch-NKIDygI8.js","/assets/ProfilePlayer-k00cr7WB.js","/assets/RecentSessions-BbRpuW2D.js","/assets/Series-D9-Osa5D.js","/assets/Series-xI6JOWdc.css","/assets/SessionCard-C12UVPLv.js","/assets/Settings-CnBs04_X.js","/assets/SettingsSwitch-CGdKzqKi.js","/assets/Television-DgaAHMl1.js","/assets/TorrentFilesDialog-E5AdppfO.js","/assets/Torrents-J__KU-UP.js","/assets/autoCaptions-CrT6zxnq.js","/assets/certificates-C50E7PlB.js","/assets/compatibility-B-l16Dxs.js","/assets/diagnostics-u_3Kls0s.js","/assets/diagnosticsModule-CQ88OIg-.js","/assets/external-link-DgW8JlVl.js","/assets/hls-_JdHj_0n.js","/assets/index-B_eGD2Lw.js","/assets/index-qC67_tMD.css","/assets/integrations-DqXDNbYb.js","/assets/mediaBase-1wdLJZKy.js","/assets/profile-BE8qHwD8.js","/assets/qr-DJ00jdmN.js","/assets/resolveArtwork-D7D1U09R.js","/assets/subtitles-CkN6O9-q.js","/assets/tmdb-CFoBVFnG.js","/assets/translation-BiERee5W.js","/assets/translation-Bk4YEhlr.js","/assets/translation-BwgDOrqO.js","/assets/translation-CLN5PVGn.js","/assets/translation-D1LqYOWC.js","/assets/translation-DUi3G2Io.js","/assets/useMutation-9A6JIPJF.js","/favicon-16x16.png","/favicon-32x32.png","/favicon.ico","/flow-192.svg","/icon.png","/index.html","/logo.png","/manrope-cyrillic-ext.woff2","/manrope-cyrillic.woff2","/manrope-latin-ext.woff2","/manrope-latin.woff2","/site.webmanifest"];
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
