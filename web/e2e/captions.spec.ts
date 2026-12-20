import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { upgradeFixture } from "./upgrade-fixture";
const path = "/flow/play/sample_data." + "x".repeat(43);
const sub = path + "/user-" + "b".repeat(32) + ".vtt";
const text = "WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nHello\n";
test("searches once for a missing track and carries it from PC to Pro without a phone login", async ({
  page,
}) => {
  await upgradeFixture(page, 1);
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "userAgent", { value: "Android" }),
  );
  const hash = "0".repeat(40);
  let downloads = 0;
  let timing: Record<string, { delay: number }> = {};
  const uploads: string[] = [];
  let overrides = { [hash + ":1"]: 0, [hash + ":2"]: 5 };
  await page.route("**/flow/profile", (r) => {
    if (r.request().method() === "POST") {
      overrides = r.request().postDataJSON().library.subtitles;
      timing = r.request().postDataJSON().library.timing;
      expect(overrides).toEqual({ [hash + ":2"]: 5 });
    }
    return r.fulfill({
      json: {
        login: "test",
        revision: 1,
        library: {
          autoCaptionLanguage: "en",
          autoCaptionSource: "subdl",
          subtitles: overrides,
          timing,
        },
      },
    });
  });
  await page.route("**/torrents", (r) =>
    r.fulfill({
      json: {
        hash,
        title: "North",
        stat: 3,
        file_stats: [{ id: 1, path: "North.S01E05.mkv", length: 10000000 }],
      },
    }),
  );
  await page.route("**/viewed", (r) => r.fulfill({ json: [] }));
  await page.route("**/subs/**", (r) =>
    r.fulfill({
      json: {
        schema_version: 1,
        source: "torrent_metadata",
        known: true,
        tracks: [],
        truncated: false,
      },
    }),
  );
  await page.route("**/flow/captions/status", (r) =>
    r.fulfill({ json: { configured: true } }),
  );
  await page.route("**/flow/captions/search", (r) =>
    r.fulfill({ json: [{ id: "abc", name: "North.S01E05", language: "en" }] }),
  );
  await page.route("**/flow/captions/download", (r) => {
    downloads++;
    return r.fulfill({ contentType: "text/vtt", body: text });
  });
  await page.route("**/flow/captions/attach", (r) => {
    expect(r.request().postDataJSON().path).toBe(path);
    uploads.push(r.request().postDataJSON().text);
    return r.fulfill({ json: { path: sub } });
  });
  await page.route("**/flow/playback-link", (r) =>
    r.fulfill({
      json: { path, expires_at: new Date(Date.now() + 600000).toISOString() },
    }),
  );
  await page.route("**/flow/network", (r) =>
    r.fulfill({
      json: {
        state: "ADDRESS_READY",
        connectivity: "ONLINE",
        checked_at: new Date().toISOString(),
        changed_at: new Date().toISOString(),
        next_check_seconds: 15,
        reannounce_count: 0,
        addresses: ["192.168.1.55"],
      },
    }),
  );
  await page.goto("/#/torrents");
  await page.getByRole("button", { name: "Files / Play", exact: true }).click();
  await page
    .locator("summary")
    .filter({ hasText: /^Subtitles$/ })
    .first()
    .click();
  const restore = page.getByRole("button", { name: /Auto · en/i });
  await restore.click();
  await expect(restore).toHaveCount(0);
  expect(overrides).toEqual({ [hash + ":2"]: 5 });
  await page.getByRole("button", { name: "Play", exact: true }).click();
  const direct = page.getByRole("link", {
    name: "Just Player Pro",
    exact: true,
  });
  await expect(direct).toHaveAttribute("href", /S\.subs=.*;S\.subs\.enable=/);
  expect(uploads).toEqual([text]);
  const input = page.getByRole("spinbutton", { name: /Subtitle delay/ });
  await input.fill("8");
  await page.getByLabel("From (m:ss)", { exact: true }).fill("0:01");
  await input
    .locator("xpath=ancestor::form")
    .getByRole("button", { name: "Save" })
    .click();
  const shifted = text.replace("01.000", "09.000").replace("02.000", "10.000");
  await expect.poll(() => uploads.at(-1)).toBe(shifted);
  expect(Object.values(timing)[0]?.delay).toBe(8);
  expect(Object.values(timing)[0]).toMatchObject({ at: 1, score: 0 });
  await page.keyboard.press("Escape");
  await page
    .getByRole("button", { name: "Play on phone", exact: true })
    .click();
  const field = page.locator("textarea[readonly]").last();
  await expect(field).toHaveValue(/user-.*vtt/);
  const qr = new URL(await field.inputValue());
  expect(qr.hostname).toBe("192.168.1.55");
  expect(new URLSearchParams(qr.hash.slice(1)).get("sub")).toBe(sub);
  expect(downloads).toBe(1);
  expect(uploads.at(-1)).toBe(shifted);
  expect(uploads.slice(1).every((value) => value === shifted)).toBe(true);
  await page.route("**/watch", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: '<h1></h1><p></p><section hidden><select></select><a id="sub"></a><a id="launch"></a><video></video><small></small><button></button><textarea></textarea><time></time></section>',
    }),
  );
  await page.evaluate(() => localStorage.setItem("flow.player.private", "1"));
  await page.goto("/watch" + qr.hash);
  await page.addScriptTag({
    content: readFileSync("../server/web/api/watch.js", "utf8"),
  });
  await page.locator("select").selectOption("pro");
  const target = encodeURIComponent(new URL(sub, page.url()).href);
  expect(await page.locator("#launch").getAttribute("href")).toContain(
    "S.subs=" + target + ";S.subs.enable=" + target + ";",
  );
  await page.locator("select").selectOption("preview");
  const privateLaunch = await page.locator("#launch").getAttribute("href");
  expect(privateLaunch).toContain("package=io.github.gnbk21.flowplayer.debug;");
  expect(privateLaunch).toContain("S.subs.enable=" + target + ";");
  await page.locator("select").selectOption("vlc");
  expect(await page.locator("#launch").getAttribute("href")).not.toContain(
    "S.subs=",
  );
});
