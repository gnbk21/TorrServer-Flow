const version="b4b2ecb3cd9c799761e3",assets=["/appearance.js","/assets/About-Di2ZMXTk.js","/assets/Add-CZI5MemW.js","/assets/AddTorrentModal-B093s2gW.js","/assets/Button-dhsPC-Kp.js","/assets/CacheMap-BJ2ixaQN.js","/assets/CaptionPanel-pphn6-iZ.js","/assets/CastButton-Cgri-nCT.js","/assets/Certificates-qWI05SY1.js","/assets/CommandPalette-D61x7hHE.js","/assets/FlowDiagnosticsDrawer-CGFlKN8I.js","/assets/FlowHealthPanel-DXOAJPri.js","/assets/FlowHistoricalChart-B8JyvJi7.js","/assets/GstRuntimeStatus-Dv4H9maB.js","/assets/Handoffs-DYc3yxeB.js","/assets/IntegrationSettings-C3_VlXC0.js","/assets/LANTest-LWpeIVqN.js","/assets/MaintenancePanel-CyilJlxt.js","/assets/Modal-DKZcDGLl.js","/assets/PhonePairingModal-TwL9lRun.js","/assets/PlaybackLinks-CRmCdxTr.js","/assets/PosterSearch-CDbz0vqC.js","/assets/ProfilePlayer-C2JrYHDe.js","/assets/RecentSessions-DODrUHyY.js","/assets/Series-CasWqW8q.js","/assets/Series-xI6JOWdc.css","/assets/SessionCard-CMfF6TOO.js","/assets/Settings-BNNzRHpj.js","/assets/Television-DtMB-MIy.js","/assets/TorrentFilesDialog-CExNXAZc.js","/assets/Torrents-7NmrU55C.js","/assets/certificates-MCXzbzfz.js","/assets/client-fh9E3pgc.js","/assets/compatibility-B-l16Dxs.js","/assets/createLucideIcon-DiXQlPBS.js","/assets/diagnosticsModule-BQeiLlpV.js","/assets/episodes-DWRfZIJ7.js","/assets/external-link-BKDRtQLs.js","/assets/flow-BIWttQ_u.js","/assets/hls-D2SbReJ5.js","/assets/index-CJWShiEc.js","/assets/index-ur0lY97-.css","/assets/integrations-DSjyDnO8.js","/assets/mediaBase-MlviG-ah.js","/assets/networkSchema-DaS68R29.js","/assets/qr-CZPQamKh.js","/assets/queries-D1FSVsvn.js","/assets/rolldown-runtime-XKyaHtl9.js","/assets/schemas-BZTWA_IM.js","/assets/schemas-Ct8qkdL4.js","/assets/subtitles-CYb5HoME.js","/assets/tmdb-CFoBVFnG.js","/assets/translation-5vkQwkVW.js","/assets/translation-Cm_j-_IR.js","/assets/translation-DCDks_3a.js","/assets/translation-DNW4SfZs.js","/assets/translation-EEVuEznw.js","/assets/translation-MLj5KTAU.js","/assets/useMutation-DiXZZ7ca.js","/assets/useQuery-BV388AOS.js","/assets/useTranslation-CAyvEUDb.js","/favicon-16x16.png","/favicon-32x32.png","/favicon.ico","/flow-192.svg","/icon.png","/index.html","/logo.png","/manrope-cyrillic-ext.woff2","/manrope-cyrillic.woff2","/manrope-latin-ext.woff2","/manrope-latin.woff2","/site.webmanifest"];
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
