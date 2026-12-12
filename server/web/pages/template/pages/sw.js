const version="68221db760325d5d5b00",assets=["/appearance.js","/assets/Add-Dwqwlhaw.js","/assets/AddTorrentModal-tG5DaOdF.js","/assets/Button-dhsPC-Kp.js","/assets/CacheMap-DSNsjmL8.js","/assets/CaptionPanel-BVdB1rA3.js","/assets/CastButton-OdxI16_Y.js","/assets/Certificates-CfKSUBk5.js","/assets/CommandPalette-Dhq6b6bp.js","/assets/FlowDiagnosticsDrawer-L5NT9Yzc.js","/assets/FlowHealthPanel-BH8qpDQl.js","/assets/FlowHistoricalChart-B8JyvJi7.js","/assets/GstRuntimeStatus-B-35ZeMF.js","/assets/Handoffs-CNUjT6wq.js","/assets/IntegrationSettings-B7F7XmXO.js","/assets/LANTest-34B8-FBn.js","/assets/MaintenancePanel-CDB2-jvK.js","/assets/Modal-noIDBrVC.js","/assets/PhonePairingModal-CHXgbBaR.js","/assets/PlaybackLinks-BqazGng9.js","/assets/PosterSearch-Dd3qCHAN.js","/assets/ProfilePlayer-B0v1HbWX.js","/assets/RecentSessions-CbSxd2vJ.js","/assets/Series-B-Azvv3s.js","/assets/Series-I-YJC1KE.css","/assets/SessionCard-BAN3YlnU.js","/assets/Settings-DYQpsg8K.js","/assets/Television-CG-EOaEI.js","/assets/TorrentFilesDialog-CcNcfToj.js","/assets/Torrents-DvccNxms.js","/assets/certificates-MCXzbzfz.js","/assets/client-fh9E3pgc.js","/assets/compatibility-B-l16Dxs.js","/assets/createLucideIcon-DiXQlPBS.js","/assets/diagnosticsModule-BVVrCOlu.js","/assets/episodes-B3rnGrWp.js","/assets/flow-CDQj5snF.js","/assets/hls-D2SbReJ5.js","/assets/index-BgVqtQJ8.css","/assets/index-BiFZ73gG.js","/assets/integrations-DSjyDnO8.js","/assets/mediaBase-B9TO_TTp.js","/assets/network-BBHES1L-.js","/assets/networkSchema-DaS68R29.js","/assets/profile-611jPJtu.js","/assets/qr-CZPQamKh.js","/assets/queries-B8VPB_QC.js","/assets/rolldown-runtime-XKyaHtl9.js","/assets/schemas-BZTWA_IM.js","/assets/schemas-Ct8qkdL4.js","/assets/subtitles-CYb5HoME.js","/assets/translation-BM0BcjzM.js","/assets/translation-BbfQ_sRb.js","/assets/translation-Be9qZeMW.js","/assets/translation-CQKB1eOn.js","/assets/translation-D0Z8dEJa.js","/assets/translation-MuiGjCQ5.js","/assets/useMutation-D2J3F1u-.js","/assets/useQuery-BV388AOS.js","/assets/useTranslation-CAyvEUDb.js","/favicon-16x16.png","/favicon-32x32.png","/favicon.ico","/flow-192.svg","/icon.png","/index.html","/logo.png","/manrope-cyrillic-ext.woff2","/manrope-cyrillic.woff2","/manrope-latin-ext.woff2","/manrope-latin.woff2","/site.webmanifest"];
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
