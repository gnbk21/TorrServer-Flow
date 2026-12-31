import { expect, it } from "vitest";
import { buildAndroidIntent } from "./intent";
it("enables only a caption attached to this Pro video, using the media origin", () => {
  const path = "/flow/play/data." + "x".repeat(43);
  const url = "http://192.168.1.20:8091" + path;
  for (const suffix of ["/media.srt", "/user-" + "a".repeat(32) + ".vtt"]) {
    const launch = buildAndroidIntent(
      url,
      "pro",
      undefined,
      undefined,
      path + suffix,
    );
    const sub = encodeURIComponent(url + suffix);
    const companion = buildAndroidIntent(
      url,
      "companion",
      21.5,
      undefined,
      path + suffix,
    );
    expect(companion).toContain("package=io.github.gnbk21.flowplayer;");
    expect(companion).toContain("i.position=21500;");
    expect(companion).toContain("S.subs.enable=" + sub + ";");
    const preview = buildAndroidIntent(
      url,
      "preview",
      undefined,
      undefined,
      path + suffix,
    );
    expect(preview).toContain("package=io.github.gnbk21.flowplayer.debug;");
    expect(preview).toContain("S.subs.enable=" + sub + ";");
    expect(launch).toContain("S.subs=" + sub + ";S.subs.enable=" + sub + ";");
    expect(
      buildAndroidIntent(url, "just", undefined, undefined, path + suffix),
    ).not.toContain("S.subs=");
  }
  for (const bad of [
    path + "/media.mkv",
    path + "/../media.srt",
    path + "/media.vtt;end",
    path.replace("data", "other") + "/media.srt",
    "https://bad.invalid/media.srt",
  ]) {
    expect(
      buildAndroidIntent(url, "pro", undefined, undefined, bad),
    ).not.toContain("S.subs=");
  }
});
it("hands Just Player an explicit bounded integer position without invented subtitle extras", () => {
  const value = buildAndroidIntent(
    "https://example.invalid/flow/play/token/media.mkv?ss=abc",
    "just",
    42.9876,
  );
  expect(value).toContain("i.position=42987;");
  expect(value).toContain("ss=abc");
  expect(value).not.toContain("S.subs");
  for (const bad of [-1, NaN, Infinity, 3e6])
    expect(
      buildAndroidIntent("https://example.invalid/media.mkv", "just", bad),
    ).not.toContain("i.position");
  expect(
    buildAndroidIntent("https://example.invalid/media.mkv", "vlc", 42),
  ).not.toContain("i.position");
});
