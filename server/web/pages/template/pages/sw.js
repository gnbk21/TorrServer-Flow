const version="158eea0ff8bc12111986",assets=["/appearance.js","/assets/Add-BJn-Sk6Z.js","/assets/AddTorrentModal-6YDMuYFG.js","/assets/Button-dhsPC-Kp.js","/assets/CacheMap-CUiLycVP.js","/assets/CaptionPanel-Cqf35r8q.js","/assets/CastButton-Cgri-nCT.js","/assets/Certificates-BSYLVnGz.js","/assets/CommandPalette-X6KEAY7e.js","/assets/FlowDiagnosticsDrawer-0kwj_Bxy.js","/assets/FlowHealthPanel-Doqro0r9.js","/assets/FlowHistoricalChart-B8JyvJi7.js","/assets/GstRuntimeStatus-BNkgPvYX.js","/assets/Handoffs-DYc3yxeB.js","/assets/IntegrationSettings-CJ73THmq.js","/assets/LANTest-Dwgq_phE.js","/assets/MaintenancePanel-DE5MpZo4.js","/assets/Modal-D_qlHNO7.js","/assets/PhonePairingModal-D_pM6WjQ.js","/assets/PlaybackLinks-BYj0XI7C.js","/assets/PosterSearch-CDbz0vqC.js","/assets/ProfilePlayer-D5mCCHDN.js","/assets/RecentSessions-Br2wgIyk.js","/assets/Series-BI_6-OEp.css","/assets/Series-BkdCALCT.js","/assets/SessionCard-Bgipg4uy.js","/assets/Settings-DPODGJ3J.js","/assets/Television-DaIpjeWZ.js","/assets/TorrentFilesDialog-DcFkI_-b.js","/assets/Torrents-DPF7FLUd.js","/assets/certificates-MCXzbzfz.js","/assets/client-fh9E3pgc.js","/assets/compatibility-B-l16Dxs.js","/assets/createLucideIcon-DiXQlPBS.js","/assets/diagnosticsModule-B_ppY7mN.js","/assets/episodes-yjT1SCb5.js","/assets/flow-BIWttQ_u.js","/assets/hls-D2SbReJ5.js","/assets/index-BamM_ee1.js","/assets/index-oZEYXeTI.css","/assets/integrations-DSjyDnO8.js","/assets/mediaBase-MlviG-ah.js","/assets/networkSchema-DaS68R29.js","/assets/qr-CZPQamKh.js","/assets/queries-D1FSVsvn.js","/assets/rolldown-runtime-XKyaHtl9.js","/assets/schemas-BZTWA_IM.js","/assets/schemas-Ct8qkdL4.js","/assets/subtitles-CYb5HoME.js","/assets/tmdb-CFoBVFnG.js","/assets/translation-Bt3TCAB7.js","/assets/translation-CDPgnOES.js","/assets/translation-D7P7P_ug.js","/assets/translation-DhQR6be5.js","/assets/translation-O7FZHEMx.js","/assets/translation-S1RlLdgm.js","/assets/useMutation-DiXZZ7ca.js","/assets/useQuery-BV388AOS.js","/assets/useTranslation-CAyvEUDb.js","/favicon-16x16.png","/favicon-32x32.png","/favicon.ico","/flow-192.svg","/icon.png","/index.html","/logo.png","/manrope-cyrillic-ext.woff2","/manrope-cyrillic.woff2","/manrope-latin-ext.woff2","/manrope-latin.woff2","/site.webmanifest"];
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
