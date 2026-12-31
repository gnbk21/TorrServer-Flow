(() => {
  const params = new URLSearchParams(location.hash.slice(1));
  const get = (selector) => document.querySelector(selector);
  const language = (params.get("lang") || navigator.language).slice(0, 2);
  const words = {
    en: [
      "Play",
      "Browser",
      "Share",
      "Subtitles",
      "Expired or unavailable. Request a fresh QR on the PC.",
      "If the player stays closed, change player or share the link.",
      "In Just Player Pro, tap Subtitles to search online.",
      "Valid until",
    ],
    ru: [
      "Смотреть",
      "Браузер",
      "Поделиться",
      "Субтитры",
      "Ссылка недоступна. Создайте новый QR-код на ПК.",
      "Если плеер не открылся, выберите другой или поделитесь ссылкой.",
      "В Just Player Pro нажмите «Субтитры» для поиска в интернете.",
      "Действует до",
    ],
    ua: [
      "Дивитися",
      "Браузер",
      "Поділитися",
      "Субтитри",
      "Створіть новий QR-код на ПК.",
      "Оберіть інший плеєр або поділіться посиланням.",
      "Пошук у Just Player Pro → Субтитри.",
      "Діє до",
    ],
    bg: [
      "Пускане",
      "Браузър",
      "Споделяне",
      "Субтитри",
      "Създайте нов QR код на компютъра.",
      "Изберете друг плейър или споделете връзката.",
      "Търсене в Just Player Pro → Субтитри.",
      "Валидно до",
    ],
    fr: [
      "Lire",
      "Navigateur",
      "Partager",
      "Sous-titres",
      "Créez un nouveau QR sur le PC.",
      "Changez de lecteur ou partagez le lien.",
      "Recherche dans Just Player Pro → Sous-titres.",
      "Valable jusqu’à",
    ],
    ro: [
      "Redă",
      "Browser",
      "Distribuie",
      "Subtitrări",
      "Creați un nou cod QR pe PC.",
      "Schimbați playerul sau distribuiți linkul.",
      "Căutați în Just Player Pro → Subtitrări.",
      "Valabil până la",
    ],
    zh: [
      "播放",
      "浏览器",
      "分享",
      "字幕",
      "请在电脑上重新生成二维码。",
      "请选择其他播放器或分享链接。",
      "在 Just Player Pro 的字幕菜单中搜索。",
      "有效期至",
    ],
  };
  const [play, browser, share, subtitles, expired, recovery, help, until] =
    words[language] || words.en;
  document.documentElement.lang = language === "ua" ? "uk" : language;
  const status = get("p"),
    section = get("section"),
    video = get("video"),
    select = get("select"),
    launch = get("#launch");
  const path = params.get("path") || "";
  let expiry = Number(params.get("exp"));
  function unavailable() {
    section.hidden = true;
    status.textContent = expired;
  }
  const match =
    /^\/flow\/play\/([A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43})(?:\/media\.[a-z0-9]{1,8})?$/.exec(path);
  if (!match || !Number.isFinite(expiry))
    return unavailable();
  const url = location.origin + path;
  section.hidden = false;
  get("h1").textContent = params.get("title") || "Flow";
  get("time").textContent = until + " " + new Date(expiry).toLocaleString();
  get("small").textContent = help;
  get("textarea").value = url;
  get("textarea").onclick = (e) => e.target.select();
  const sub = params.get("sub");
  let proSubtitle = "";
  if (
    sub &&
    sub.startsWith("/flow/play/" + match[1] + "/") &&
    /\.(srt|vtt|ass|ssa)$/.test(sub) &&
    /^\/flow\/play\/[\w.-]+\/(?:media\.\w+|user-[0-9a-f]{32}\.vtt)$/.test(sub)
  ) {
    const link = get("#sub");
    proSubtitle = encodeURIComponent(location.origin + sub);
    get("small").textContent = "";
    link.hidden = false;
    link.href = sub;
    link.textContent = subtitles;
    {
      const track = document.createElement("track");
      track.kind = "subtitles";
      track.src = sub + (sub.endsWith(".vtt") ? "" : "?format=vtt");
      track.default = true;
      track.label = subtitles;
      video.append(track);
    }
  }
  const players = {
    pro: "app.justplayerpro.android",
    companion: "io.github.gnbk21.flowplayer",
    preview: "io.github.gnbk21.flowplayer.debug",
    just: "com.brouken.player",
    flow: "com.brouken.player.flow",
    vlc: "org.videolan.vlc",
  };
  const labels = {
    pro: "Just Player Pro",
    companion: "Flow Player",
    just: "Just Player",
    flow: "Flow Player (legacy)",
    preview: "Flow Player · Private",
    vlc: "VLC",
    browser,
  };
  let privatePlayer = false;
  try {
    privatePlayer = localStorage.getItem("flow.player.private") === "1";
  } catch {}
  if (!privatePlayer) delete labels.preview;
  for (const [id, name] of Object.entries(labels))
    select.add(new Option(name, id));
  const key = "flow.player.v1";
  try {
    const id = localStorage.getItem(key);
    if (Object.hasOwn(labels, id)) select.value = id;
    else if (!/Android/i.test(navigator.userAgent)) select.value = "browser";
  } catch {}
  const resume = Number(params.get("resume"));
  const position =
    Number.isInteger(resume) && resume > 0 && resume <= 2147483647 ? resume : 0;
  video.onloadedmetadata = () => {
    if (position) video.currentTime = position / 1000;
  };
  function update() {
    const pkg = players[select.value];
    launch.textContent = play + " · " + labels[select.value];
    launch.href = pkg
      ? "intent://" +
        location.host +
        path +
        "#Intent;scheme=" +
        location.protocol.slice(0, -1) +
        ";package=" +
        pkg +
        ";type=video/*;" +
        (["pro", "preview", "companion"].includes(select.value) && proSubtitle
          ? "S.subs=" + proSubtitle + ";S.subs.enable=" + proSubtitle + ";"
          : "") +
        (position && ["just", "flow", "companion"].includes(select.value)
          ? "i.position=" + position + ";"
          : "") +
        "S.browser_fallback_url=" +
        encodeURIComponent(
          location.origin +
            "/watch#" +
            new URLSearchParams({ ...Object.fromEntries(params), retry: "1" }),
        ) +
        ";end"
      : url;
  }
  select.onchange = update;
  update();
  launch.onclick = (e) => {
    try {
      localStorage.setItem(key, select.value);
    } catch {}
    if (select.value === "browser") {
      e.preventDefault();
      video.hidden = false;
      video.src = url;
      video.play().catch(() => (status.textContent = recovery));
    } else {
      video.pause();
      status.textContent = recovery;
    }
  };
  video.onerror = () => (status.textContent = recovery);
  if (navigator.share) {
    const btn = get("button");
    btn.hidden = false;
    btn.textContent = share;
    btn.onclick = () =>
      navigator.share({ url }).catch(() => get("textarea").select());
  }
  if (params.has("retry")) status.textContent = recovery;
  async function verifyLifetime(){
    try {
      // The lease belongs to the signed grant, independent of its media suffix.
      const response = await fetch("/flow/play/" + encodeURIComponent(match[1]) + "?lease=1", {
        cache: "no-store",
        credentials: "omit",
        mode: "same-origin",
        redirect: "error",
      });
      if(!response.ok)return unavailable();
      expiry=Date.parse((await response.json()).expires);
      if(!Number.isFinite(expiry)||expiry<=Date.now())return unavailable();
      get("time").textContent=until+" "+new Date(expiry).toLocaleString();
      section.hidden=false;
      schedule();
    } catch {unavailable()}
  }
  function schedule(){
    if(expiry<=Date.now())section.hidden=true;
    setTimeout(verifyLifetime,Math.max(0,Math.min(86400000,expiry-Date.now())));
  }
  schedule();
})();
