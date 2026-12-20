const version="fdd089f3286d9fe65988",assets=["/appearance.js","/assets/About-3HIrfGHr.js","/assets/Add-CxuMGtU3.js","/assets/AddTorrentModal-KRwAFPCQ.js","/assets/CacheMap-D39zdXsy.js","/assets/CaptionPanel-DSLr6rpg.js","/assets/CastButton-DJHZMKRG.js","/assets/Certificates-BGbO7-K8.js","/assets/CommandPalette-BiE_qLs4.js","/assets/FlowDiagnosticsDrawer-3Da7r7iA.js","/assets/FlowHealthPanel-Co9SH-ku.js","/assets/FlowHistoricalChart-CpecdXNq.js","/assets/GstRuntimeStatus-CgdarVtC.js","/assets/Handoffs-DDzd9k4y.js","/assets/IntegrationSettings-UsU3lU7K.js","/assets/LANTest-CeFhztOA.js","/assets/MaintenancePanel-C4hHWxJs.js","/assets/Modal-BEZV0SOr.js","/assets/PhonePairingModal-CEeaBrie.js","/assets/PlaybackLinks-ppRip1gj.js","/assets/PosterSearch-xrqWPhCG.js","/assets/ProfilePlayer-DZ_vHzrZ.js","/assets/RecentSessions-pZt3yFrU.js","/assets/Series-lpkqWm-6.js","/assets/Series-xI6JOWdc.css","/assets/SessionCard-B8Ms6m_E.js","/assets/Settings-FnX7flSM.js","/assets/SettingsSwitch-BmRO0gh6.js","/assets/Television-g0RwrMGv.js","/assets/TorrentFilesDialog-n0IU7NDr.js","/assets/Torrents-DxucstP_.js","/assets/autoCaptions-DAnwl3Vl.js","/assets/certificates-QevjeZaa.js","/assets/compatibility-B-l16Dxs.js","/assets/diagnostics-CE6qGJoY.js","/assets/diagnosticsModule-DWpNqXRe.js","/assets/external-link-C5B7b3Wp.js","/assets/hls-_JdHj_0n.js","/assets/index-CM9wAxb8.css","/assets/index-pMWMDhYx.js","/assets/integrations-CXd9ZM_I.js","/assets/mediaBase-Cpab0kQt.js","/assets/profile-B76H3I-U.js","/assets/qr-BWBGPIP1.js","/assets/resolveArtwork-CKWCPjT4.js","/assets/subtitles-NIbotWyK.js","/assets/tmdb-CFoBVFnG.js","/assets/translation-9SK6pUpW.js","/assets/translation-BX_cncVs.js","/assets/translation-C2f-AKAn.js","/assets/translation-CrPclK-b.js","/assets/translation-CuhchMrK.js","/assets/translation-DquwvFuG.js","/assets/useMutation-CbS9B14H.js","/favicon-16x16.png","/favicon-32x32.png","/favicon.ico","/flow-192.svg","/icon.png","/index.html","/logo.png","/manrope-cyrillic-ext.woff2","/manrope-cyrillic.woff2","/manrope-latin-ext.woff2","/manrope-latin.woff2","/site.webmanifest"];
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
