const version="4f87ace7c2ad402101b2",assets=["/appearance.js","/assets/About-CDjVDW2o.js","/assets/Add-DskmjBp_.js","/assets/AddTorrentModal-DENXADr4.js","/assets/CacheMap-BXcE_PgW.js","/assets/CaptionPanel-BvrRhyDH.js","/assets/CastButton-HoIKdiS6.js","/assets/Certificates-CYRNrHeh.js","/assets/CommandPalette-BwWT_K9j.js","/assets/FlowDiagnosticsDrawer-Cp1VRDEi.js","/assets/FlowHealthPanel-Cd_b_Ekg.js","/assets/FlowHistoricalChart-B28ruIJL.js","/assets/GstRuntimeStatus-He9lqWK8.js","/assets/Handoffs-DQ2Qj3yQ.js","/assets/IntegrationSettings-CFlynBwg.js","/assets/LANTest-hUPMk8sa.js","/assets/MaintenancePanel-DtY7mmsK.js","/assets/Modal-DNB04Qdl.js","/assets/PhonePairingModal-BkutiK3_.js","/assets/PlaybackLinks-CvMYF1lQ.js","/assets/PosterSearch-U-LUVFCT.js","/assets/ProfilePlayer-B1EQyfzi.js","/assets/RecentSessions-6x3ebUiT.js","/assets/Series-D2B0FYR7.js","/assets/Series-xI6JOWdc.css","/assets/SessionCard-xErWfoWl.js","/assets/Settings-v0sQhkUD.js","/assets/SettingsSwitch-Bs1-CWtz.js","/assets/Television-2MpjmR4A.js","/assets/TorrentFilesDialog-BDLdB-KO.js","/assets/Torrents-BBYqvu0l.js","/assets/autoCaptions-Dx4krfNo.js","/assets/certificates-Bxi9xkt0.js","/assets/compatibility-B-l16Dxs.js","/assets/diagnostics-BGxNSWJl.js","/assets/diagnosticsModule-5NAYo9WA.js","/assets/external-link-CyezsHMB.js","/assets/hls-_JdHj_0n.js","/assets/index-D3OI1XAm.js","/assets/index-DfjoPjfz.css","/assets/integrations-NqKTDhjm.js","/assets/mediaBase-BKuHVcIT.js","/assets/profile--0YPU1f0.js","/assets/qr-8BDpbL7L.js","/assets/resolveArtwork-zGbU_-8Z.js","/assets/subtitles-C4ruBPwA.js","/assets/tmdb-CFoBVFnG.js","/assets/translation-AAIZJyVZ.js","/assets/translation-ASlvzYmo.js","/assets/translation-BEN-vJey.js","/assets/translation-C9Jlm8ru.js","/assets/translation-CuWxNqJj.js","/assets/translation-lbafRWNb.js","/assets/useMutation-C_9ss69y.js","/favicon-16x16.png","/favicon-32x32.png","/favicon.ico","/flow-192.svg","/icon.png","/index.html","/logo.png","/manrope-cyrillic-ext.woff2","/manrope-cyrillic.woff2","/manrope-latin-ext.woff2","/manrope-latin.woff2","/site.webmanifest"];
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
