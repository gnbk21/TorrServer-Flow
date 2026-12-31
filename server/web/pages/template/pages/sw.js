const version="d7453a0a9b921c664e16",assets=["/appearance.js","/assets/About-Vk1Whtuu.js","/assets/Add-CVgfai3T.js","/assets/AddTorrentModal-sUe_NaJj.js","/assets/CacheMap-BfXBWj2b.js","/assets/CaptionPanel-CpqdKpdp.js","/assets/CastButton-A_VI1dEg.js","/assets/Certificates-C_faFJ4S.js","/assets/CommandPalette-Bm0pZwxP.js","/assets/FlowDiagnosticsDrawer-DcHoZlLw.js","/assets/FlowHealthPanel-CHYq27O7.js","/assets/FlowHistoricalChart-Dri2mrqR.js","/assets/GstRuntimeStatus-B4k7AOLs.js","/assets/Handoffs-DSCp5XvY.js","/assets/IntegrationSettings-CEIu2NVl.js","/assets/LANTest-O5kuztyy.js","/assets/MaintenancePanel-DherDIiR.js","/assets/Modal-WLoxq38V.js","/assets/PhonePairingModal-ClZeRiYQ.js","/assets/PlaybackLinks-Bho0jgCd.js","/assets/PosterSearch-COaljGzu.js","/assets/ProfilePlayer-CFNFAUbc.js","/assets/RecentSessions-BfvNo7P8.js","/assets/Series-Bn5tbGO6.js","/assets/Series-xI6JOWdc.css","/assets/SessionCard-B5lnO2L7.js","/assets/Settings-CbmfVm78.js","/assets/Television-_fE1_zg6.js","/assets/TorrentFilesDialog-CQiD_1cc.js","/assets/Torrents-yKPUO_Qr.js","/assets/autoCaptions-Bd3w0KSc.js","/assets/certificates-D6dhv-ZZ.js","/assets/compatibility-B-l16Dxs.js","/assets/diagnostics-CZeSzhUe.js","/assets/diagnosticsModule-bomY5CK3.js","/assets/external-link-CJHnS6hy.js","/assets/hls-_JdHj_0n.js","/assets/index-BwHs2LhX.js","/assets/index-Chmbt7Fy.css","/assets/integrations-jtuFTYsI.js","/assets/mediaBase-BaG0RmaV.js","/assets/profile-BKsZUyKY.js","/assets/qr-DJZ8CT1E.js","/assets/resolveArtwork-V9q0sDfn.js","/assets/subtitles-BgqYyBnt.js","/assets/tmdb-CFoBVFnG.js","/assets/translation-BWOoJclX.js","/assets/translation-CH50wd7v.js","/assets/translation-CqAYmhmS.js","/assets/translation-Csr6-oP9.js","/assets/translation-DVkfGTbU.js","/assets/translation-DqeNPpfD.js","/assets/useMutation-D5ve2-Xu.js","/favicon-16x16.png","/favicon-32x32.png","/favicon.ico","/flow-192.svg","/icon.png","/index.html","/logo.png","/manrope-cyrillic-ext.woff2","/manrope-cyrillic.woff2","/manrope-latin-ext.woff2","/manrope-latin.woff2","/site.webmanifest"];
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
