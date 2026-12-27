const version="626e736be0efa0c56a61",assets=["/appearance.js","/assets/About-DBGmjJGk.js","/assets/Add-l4O8lEDo.js","/assets/AddTorrentModal-Bbtw8ybC.js","/assets/CacheMap-XHr0WvuB.js","/assets/CaptionPanel-Cjxq0gru.js","/assets/CastButton-Cw39GXDX.js","/assets/Certificates--cjLWoTQ.js","/assets/CommandPalette-Bjetts_i.js","/assets/FlowDiagnosticsDrawer-Bw10WUpx.js","/assets/FlowHealthPanel-Cy9ZCkR9.js","/assets/FlowHistoricalChart-DWvF_Le5.js","/assets/GstRuntimeStatus-CCkARqej.js","/assets/Handoffs-D9YJ1IHs.js","/assets/IntegrationSettings-CstY3WHN.js","/assets/LANTest-DIg4ewHv.js","/assets/MaintenancePanel-CiLmvbCS.js","/assets/Modal-tnt22uc_.js","/assets/PhonePairingModal-BCTligan.js","/assets/PlaybackLinks-PD6qHiO_.js","/assets/PosterSearch-BwUAWTyk.js","/assets/ProfilePlayer-CPkhtj5M.js","/assets/RecentSessions-DmFXWLo7.js","/assets/Series-DFLbNlDr.js","/assets/Series-xI6JOWdc.css","/assets/SessionCard-D-pbbM8m.js","/assets/Settings-Dl_WHffa.js","/assets/SettingsSwitch-CcL5k2IV.js","/assets/Television-1bUaRvgJ.js","/assets/TorrentFilesDialog-CYF4MY0A.js","/assets/Torrents-CIM2V3J0.js","/assets/autoCaptions-vN0C05ks.js","/assets/certificates-DdPnJfTc.js","/assets/compatibility-B-l16Dxs.js","/assets/diagnostics-DSI9BZDy.js","/assets/diagnosticsModule-B0qeIUsc.js","/assets/external-link-ULXxP3ht.js","/assets/hls-_JdHj_0n.js","/assets/index-B8IJLcTb.js","/assets/index-BNyS3_Is.css","/assets/integrations-CsJ3ck3i.js","/assets/mediaBase-SHRNgmEm.js","/assets/profile-BbcQx5W1.js","/assets/qr-BTGTWC50.js","/assets/resolveArtwork-D-pIOG8n.js","/assets/subtitles-AXSzsxSx.js","/assets/tmdb-CFoBVFnG.js","/assets/translation-BrwAlSLo.js","/assets/translation-C8BECvbh.js","/assets/translation-DRGqjsHV.js","/assets/translation-DWi9rkIV.js","/assets/translation-DgA6QInF.js","/assets/translation-DwpeCTtQ.js","/assets/useMutation-YxnNadRq.js","/favicon-16x16.png","/favicon-32x32.png","/favicon.ico","/flow-192.svg","/icon.png","/index.html","/logo.png","/manrope-cyrillic-ext.woff2","/manrope-cyrillic.woff2","/manrope-latin-ext.woff2","/manrope-latin.woff2","/site.webmanifest"];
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
