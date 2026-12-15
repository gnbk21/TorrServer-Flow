const version="906d358c00fef82a1b96",assets=["/appearance.js","/assets/About-CEnDGKCq.js","/assets/Add-BH6aESBP.js","/assets/AddTorrentModal-BA8JMhNu.js","/assets/CacheMap-oa1upOaD.js","/assets/CaptionPanel-BciGu7EW.js","/assets/CastButton-C10yn-tj.js","/assets/Certificates-CPeUJhUr.js","/assets/CommandPalette-DmPJDxZv.js","/assets/FlowDiagnosticsDrawer-CvdzUPXP.js","/assets/FlowHealthPanel-D9xPlFD2.js","/assets/FlowHistoricalChart-vHMzhVN5.js","/assets/GstRuntimeStatus-DKNJedcn.js","/assets/Handoffs-lAOboyKd.js","/assets/IntegrationSettings-DKU06X3W.js","/assets/LANTest-BYj3x0NN.js","/assets/MaintenancePanel-DAX-2PzT.js","/assets/Modal-CkslafOJ.js","/assets/PhonePairingModal-B3hAzeZM.js","/assets/PlaybackLinks-C437Xyo2.js","/assets/PosterSearch-Cx8cTSO3.js","/assets/ProfilePlayer-v_0kfKza.js","/assets/RecentSessions-BvVDwAH_.js","/assets/Series-TfDurBhz.js","/assets/Series-xI6JOWdc.css","/assets/SessionCard-BU7Geust.js","/assets/Settings-D-r5IcSo.js","/assets/Television-De4ij1X2.js","/assets/TorrentFilesDialog-DcmEkxU5.js","/assets/Torrents-BV7GYhee.js","/assets/certificates-DXfbC5GX.js","/assets/compatibility-B-l16Dxs.js","/assets/diagnosticsModule-BLzOv9Ef.js","/assets/episodes-BaVAfbeR.js","/assets/external-link-D_MdML8y.js","/assets/hls-_JdHj_0n.js","/assets/index-D0EXgEFM.css","/assets/index-DRCtRb8n.js","/assets/integrations-uZz2oVQh.js","/assets/mediaBase-n9rKXS9M.js","/assets/profile-dQ9gHsUe.js","/assets/qr-BOdkVBdJ.js","/assets/subtitles-vmQcINmS.js","/assets/tmdb-CFoBVFnG.js","/assets/torrentLink-2UV4kTQo.js","/assets/translation-BSKXeG2Z.js","/assets/translation-BqN-6SXy.js","/assets/translation-C3v7HZN_.js","/assets/translation-CXY0oJya.js","/assets/translation-DM2WmZrz.js","/assets/translation-DiSfE0BS.js","/assets/useMutation-BKc_e5al.js","/favicon-16x16.png","/favicon-32x32.png","/favicon.ico","/flow-192.svg","/icon.png","/index.html","/logo.png","/manrope-cyrillic-ext.woff2","/manrope-cyrillic.woff2","/manrope-latin-ext.woff2","/manrope-latin.woff2","/site.webmanifest"];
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
