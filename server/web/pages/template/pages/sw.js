const version="a2f2f5644fb302cc5e7f",assets=["/appearance.js","/assets/About-3TU9Mz9q.js","/assets/Add-C-8BZmmn.js","/assets/AddTorrentModal-9fr6Y38W.js","/assets/CacheMap-CpxGP5up.js","/assets/CaptionPanel-9RqG3CFa.js","/assets/CastButton-WwaVT10w.js","/assets/Certificates-CSb_5ehJ.js","/assets/CommandPalette-0Dk2tg3I.js","/assets/FlowDiagnosticsDrawer-VZWlyWcI.js","/assets/FlowHealthPanel-Vykp5YHU.js","/assets/FlowHistoricalChart-CSgNRNFN.js","/assets/GstRuntimeStatus-DF5pEG7z.js","/assets/Handoffs-HkCHP_Nq.js","/assets/IntegrationSettings-BZWs_iQQ.js","/assets/LANTest-Cj9xcTgE.js","/assets/MaintenancePanel-D0KlolIF.js","/assets/Modal-XNkb1NYc.js","/assets/PhonePairingModal-C5mbeENy.js","/assets/PlaybackLinks-COu2LcMI.js","/assets/PosterSearch-aIumD4-L.js","/assets/ProfilePlayer-B3WWYFj8.js","/assets/RecentSessions-Do9_uuUK.js","/assets/Series-CmYQQW0h.js","/assets/Series-xI6JOWdc.css","/assets/SessionCard-cFgEKrWt.js","/assets/Settings-C3Rai2mN.js","/assets/SettingsSwitch-CwnUtACj.js","/assets/Television-Bifk63-4.js","/assets/TorrentFilesDialog-BtyA3a8o.js","/assets/Torrents-Dmj3MSUA.js","/assets/autoCaptions-B409TX6S.js","/assets/certificates-Xs5Z8dZD.js","/assets/compatibility-B-l16Dxs.js","/assets/diagnostics-DMC3wdBI.js","/assets/diagnosticsModule-d2p5YjXL.js","/assets/external-link-B6I3dykv.js","/assets/hls-_JdHj_0n.js","/assets/index-B5XS6nKA.css","/assets/index-CmBpgKsF.js","/assets/integrations-D3wY3CDL.js","/assets/mediaBase-iT-L6Mtl.js","/assets/profile-BDrYQxEH.js","/assets/qr-Cd7KlXZ9.js","/assets/resolveArtwork-Vcqu6Z8c.js","/assets/subtitles-C7frDEwY.js","/assets/tmdb-CFoBVFnG.js","/assets/translation-9SK6pUpW.js","/assets/translation-BX_cncVs.js","/assets/translation-C2f-AKAn.js","/assets/translation-CrPclK-b.js","/assets/translation-CuhchMrK.js","/assets/translation-DquwvFuG.js","/assets/useMutation-B1zzP6Bd.js","/favicon-16x16.png","/favicon-32x32.png","/favicon.ico","/flow-192.svg","/icon.png","/index.html","/logo.png","/manrope-cyrillic-ext.woff2","/manrope-cyrillic.woff2","/manrope-latin-ext.woff2","/manrope-latin.woff2","/site.webmanifest"];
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
