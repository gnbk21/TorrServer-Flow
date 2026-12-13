const version="4a062424049f5f72f863",assets=["/appearance.js","/assets/About-BkBIejt0.js","/assets/Add-DCmrpniE.js","/assets/AddTorrentModal-Bcqbj8gE.js","/assets/Button-dhsPC-Kp.js","/assets/CacheMap-CyzW1tU-.js","/assets/CaptionPanel-CYGw9JWo.js","/assets/CastButton-Cgri-nCT.js","/assets/Certificates-2FWTfA0P.js","/assets/CommandPalette-BqjsRNri.js","/assets/FlowDiagnosticsDrawer-C3v_vQ5k.js","/assets/FlowHealthPanel-CivdmDVH.js","/assets/FlowHistoricalChart-B8JyvJi7.js","/assets/GstRuntimeStatus-B7tng4Xy.js","/assets/Handoffs-DYc3yxeB.js","/assets/IntegrationSettings-BSUANauD.js","/assets/LANTest-CvEmfJGL.js","/assets/MaintenancePanel-wjZr3PNt.js","/assets/Modal-e0T8xJVT.js","/assets/PhonePairingModal-Cwdwz8fG.js","/assets/PlaybackLinks-C_G2m62j.js","/assets/PosterSearch-CDbz0vqC.js","/assets/ProfilePlayer-DXGKYmpP.js","/assets/RecentSessions-DXFHX4RJ.js","/assets/Series-BI_6-OEp.css","/assets/Series-CH8Pp0_B.js","/assets/SessionCard-AMPbeWB-.js","/assets/Settings-D6KdUjAu.js","/assets/Television-B1BxPmBb.js","/assets/TorrentFilesDialog-BH1AxXHG.js","/assets/Torrents-C-mwnfUz.js","/assets/certificates-MCXzbzfz.js","/assets/client-fh9E3pgc.js","/assets/compatibility-B-l16Dxs.js","/assets/createLucideIcon-DiXQlPBS.js","/assets/diagnosticsModule-BTT1Mha6.js","/assets/episodes-Dv9g1jwQ.js","/assets/external-link-BKDRtQLs.js","/assets/flow-BIWttQ_u.js","/assets/hls-D2SbReJ5.js","/assets/index--9cR49uv.css","/assets/index-MtJyN210.js","/assets/integrations-DSjyDnO8.js","/assets/mediaBase-MlviG-ah.js","/assets/networkSchema-DaS68R29.js","/assets/qr-CZPQamKh.js","/assets/queries-D1FSVsvn.js","/assets/rolldown-runtime-XKyaHtl9.js","/assets/schemas-BZTWA_IM.js","/assets/schemas-Ct8qkdL4.js","/assets/subtitles-CYb5HoME.js","/assets/tmdb-CFoBVFnG.js","/assets/translation-BQENG6fA.js","/assets/translation-BjyxmbdU.js","/assets/translation-Bt8KkA9L.js","/assets/translation-DTAQiyBr.js","/assets/translation-VxqnN6LD.js","/assets/translation-ft1fS6rz.js","/assets/useMutation-DiXZZ7ca.js","/assets/useQuery-BV388AOS.js","/assets/useTranslation-CAyvEUDb.js","/favicon-16x16.png","/favicon-32x32.png","/favicon.ico","/flow-192.svg","/icon.png","/index.html","/logo.png","/manrope-cyrillic-ext.woff2","/manrope-cyrillic.woff2","/manrope-latin-ext.woff2","/manrope-latin.woff2","/site.webmanifest"];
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
