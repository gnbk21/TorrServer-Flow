export function isAndroidDevice(): boolean {
  return /Android/i.test(navigator.userAgent);
}
export function isAppleDevice(): boolean {
  return /iPhone|iPad|iPod|Macintosh/i.test(navigator.userAgent);
}
export interface IntentUrls {
  justPlayerIntent?: string;
  vlcIntent?: string;
  webStreamUrl: string;
}
export function safeStreamUrl(value: string): URL {
  const url = new URL(value);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password
  )
    throw new Error("Expected an HTTP(S) URL without credentials");
  url.hash = "";
  return url;
}
export function buildAndroidIntent(
  streamUrl: string,
  player: "just" | "companion" | "preview" | "pro" | "flow" | "vlc" = "just",
  startSeconds?: number,
  recovery?: string,
  subtitlePath?: string,
): string {
  const url = safeStreamUrl(streamUrl);
  const data = url.href.slice(url.protocol.length + 2).replace(/;/g, "%3B");
  const position =
    (player === "just" || player === "flow" || player === "companion") &&
    startSeconds !== undefined &&
    Number.isFinite(startSeconds) &&
    startSeconds > 0 &&
    startSeconds * 1000 <= 2147483647
      ? `i.position=${Math.floor(startSeconds * 1000)};`
      : "";
  const packages = {
    pro: "app.justplayerpro.android",
    companion: "io.github.gnbk21.flowplayer",
    preview: "io.github.gnbk21.flowplayer.debug",
    flow: "com.brouken.player.flow",
    just: "com.brouken.player",
    vlc: "org.videolan.vlc",
  };
  const recoveryURL = recovery || url.origin + "/watch#retry=1";
  // Pro 5.5 accepts one URL as a string for both the available and active track.
  const base = url.pathname.match(
    /^\/flow\/play\/([\w-]+\.[\w-]{43})(?:\/media\.[a-z0-9]{1,8})?$/,
  )?.[1];
  const sub =
    (player === "pro" || player === "preview" || player === "companion") &&
    base &&
    subtitlePath?.startsWith("/flow/play/" + base + "/") &&
    /^\/flow\/play\/[\w.-]+\/(?:media\.(?:srt|vtt|ass|ssa)|user-[0-9a-f]{32}\.vtt)$/.test(
      subtitlePath,
    )
      ? encodeURIComponent(url.origin + subtitlePath)
      : "";
  const fallback =
    "S.browser_fallback_url=" + encodeURIComponent(recoveryURL) + ";";
  return (
    "intent://" +
    data +
    "#Intent;scheme=" +
    url.protocol.slice(0, -1) +
    ";package=" +
    packages[player] +
    ";type=video/*;" +
    position +
    (sub ? "S.subs=" + sub + ";S.subs.enable=" + sub + ";" : "") +
    fallback +
    "end"
  );
}
export function buildIntentUrls(
  streamUrl: string,
  startSeconds?: number,
): IntentUrls {
  const url = safeStreamUrl(streamUrl).href;
  return {
    webStreamUrl: url,
    justPlayerIntent: isAndroidDevice()
      ? buildAndroidIntent(url, "just", startSeconds)
      : undefined,
    vlcIntent: isAndroidDevice() ? buildAndroidIntent(url, "vlc") : undefined,
  };
}
