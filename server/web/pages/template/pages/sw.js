const version="269daa304bfa9159b79d",assets=["/appearance.js","/assets/About-Bv9jCD0c.js","/assets/Add-BT0NTyb6.js","/assets/AddTorrentModal-FgrZKfJ7.js","/assets/Button-dhsPC-Kp.js","/assets/CacheMap-PdmczS5Z.js","/assets/CaptionPanel-D9go1l4K.js","/assets/CastButton-Cpdgf-Bn.js","/assets/Certificates-D_qKiTt_.js","/assets/CommandPalette-DNZGcgt2.js","/assets/FlowDiagnosticsDrawer-C1yxB4PK.js","/assets/FlowHealthPanel-r8CJaKm8.js","/assets/FlowHistoricalChart-B8JyvJi7.js","/assets/GstRuntimeStatus-xp-WuSlW.js","/assets/Handoffs-BGJlhhIP.js","/assets/IntegrationSettings-c9c-bJwY.js","/assets/LANTest-CL9rliYR.js","/assets/MaintenancePanel-B2w5sCcb.js","/assets/Modal-CX_svTrC.js","/assets/PhonePairingModal-H_6xEb_M.js","/assets/PlaybackLinks-CtC7G62l.js","/assets/PosterSearch-CDbz0vqC.js","/assets/ProfilePlayer-KWJLgDd_.js","/assets/RecentSessions-DZAx19RR.js","/assets/Series-BTGnKtbB.js","/assets/Series-xI6JOWdc.css","/assets/SessionCard-CaYCI0J2.js","/assets/Settings-C_I5jObZ.js","/assets/Television-qszlbmbv.js","/assets/TorrentFilesDialog-DNGwwVqB.js","/assets/Torrents-D6aI6lZh.js","/assets/certificates-MCXzbzfz.js","/assets/client-fh9E3pgc.js","/assets/compatibility-B-l16Dxs.js","/assets/createLucideIcon-DiXQlPBS.js","/assets/diagnosticsModule-DHmn2VsZ.js","/assets/episodes-BbakaFmh.js","/assets/external-link-BKDRtQLs.js","/assets/flow-DFMvc4Df.js","/assets/hls-D2SbReJ5.js","/assets/index-BlD7u3s0.js","/assets/index-ur0lY97-.css","/assets/integrations-DSjyDnO8.js","/assets/mediaBase-DfEuEmBz.js","/assets/networkSchema-DaS68R29.js","/assets/qr-CZPQamKh.js","/assets/queries-DlX8Apfb.js","/assets/rolldown-runtime-XKyaHtl9.js","/assets/schemas-Ct8qkdL4.js","/assets/schemas-HuISoGDy.js","/assets/subtitles-CYb5HoME.js","/assets/tmdb-CFoBVFnG.js","/assets/torrentLink-2UV4kTQo.js","/assets/translation-BSKXeG2Z.js","/assets/translation-BqN-6SXy.js","/assets/translation-C3v7HZN_.js","/assets/translation-CXY0oJya.js","/assets/translation-DM2WmZrz.js","/assets/translation-DiSfE0BS.js","/assets/useMutation-CVGKLMYC.js","/assets/useQuery-BV388AOS.js","/assets/useTranslation-CAyvEUDb.js","/favicon-16x16.png","/favicon-32x32.png","/favicon.ico","/flow-192.svg","/icon.png","/index.html","/logo.png","/manrope-cyrillic-ext.woff2","/manrope-cyrillic.woff2","/manrope-latin-ext.woff2","/manrope-latin.woff2","/site.webmanifest"];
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
