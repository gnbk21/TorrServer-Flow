const version="1230236202777d69f00e",assets=["/appearance.js","/assets/About-BJzq_Yx5.js","/assets/Add-DIwHJ_Bm.js","/assets/AddTorrentModal-rErBntpR.js","/assets/CacheMap-BVEUaDCM.js","/assets/CaptionPanel-MuX0Ycv2.js","/assets/CastButton-DnWlk7y2.js","/assets/Certificates-BX59Zyo3.js","/assets/CommandPalette-CGHkg6wC.js","/assets/FlowDiagnosticsDrawer-Cw5FY0Kg.js","/assets/FlowHealthPanel-D6d9UHVX.js","/assets/FlowHistoricalChart-B4YRyQqu.js","/assets/GstRuntimeStatus-_zCQIfVU.js","/assets/Handoffs-Bz4t_Khe.js","/assets/IntegrationSettings-f5jjGjua.js","/assets/LANTest-BPSX-1q0.js","/assets/MaintenancePanel-B1UnasER.js","/assets/Modal-D-VN1OTj.js","/assets/PhonePairingModal-B-xGKvIq.js","/assets/PlaybackLinks-q4hTNq_t.js","/assets/PosterSearch-BrrYxH10.js","/assets/ProfilePlayer-CFa721fz.js","/assets/RecentSessions-CGM_8skq.js","/assets/Series-tF8UI8qZ.js","/assets/Series-xI6JOWdc.css","/assets/SessionCard-M_Jrjdz0.js","/assets/Settings-DrioJs0A.js","/assets/Television-D6XyHfIx.js","/assets/TorrentFilesDialog-DcR3rLCI.js","/assets/Torrents-Bc98wh8U.js","/assets/certificates-BqzCLpkS.js","/assets/compatibility-B-l16Dxs.js","/assets/diagnosticsModule-ZH_ZSw0P.js","/assets/episodes-BHIm7Cxi.js","/assets/external-link-CTjovXds.js","/assets/hls-_JdHj_0n.js","/assets/index-BtzW1nZq.js","/assets/index-CDEDwsjw.css","/assets/integrations-BdnHgiDf.js","/assets/mediaBase-4A1KMFjV.js","/assets/profile-DbUlxx-N.js","/assets/qr-Bu13kRSN.js","/assets/subtitles-CbQWr2oJ.js","/assets/tmdb-CFoBVFnG.js","/assets/torrentLink-2UV4kTQo.js","/assets/translation-BSKXeG2Z.js","/assets/translation-BqN-6SXy.js","/assets/translation-C3v7HZN_.js","/assets/translation-CXY0oJya.js","/assets/translation-DM2WmZrz.js","/assets/translation-DiSfE0BS.js","/assets/useMutation-D9PWz6jK.js","/favicon-16x16.png","/favicon-32x32.png","/favicon.ico","/flow-192.svg","/icon.png","/index.html","/logo.png","/manrope-cyrillic-ext.woff2","/manrope-cyrillic.woff2","/manrope-latin-ext.woff2","/manrope-latin.woff2","/site.webmanifest"];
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
