import { test, expect } from "@playwright/test";
import { upgradeFixture } from "./upgrade-fixture";
test("a manual file choice survives reload and reaches the Android picker without another search", async ({
  page,
}) => {
  await upgradeFixture(page, 1);
  const hash = "0".repeat(40);
  const id = "b".repeat(32);
  const text = "WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nHello again.\n";
  const path = "/flow/play/file." + "y".repeat(43);
  let saved = false,
    attachments = 0,
    grants = 0,
    searches = 0;
  await page.addInitScript(() => {
    localStorage.setItem("flow.player.private", "1");
    Object.defineProperty(navigator, "userAgent", { value: "Android" });
    localStorage.setItem("flow.player.v1", "pro");
  });
  const profile = () => ({
    login: "demo",
    revision: saved ? 3 : 2,
    library: {},
    captionChoices: saved
      ? { [hash + ":1"]: { id, name: "movie.en.srt" } }
      : {},
  });
  await page.route("**/torrents", (r) =>
    r.fulfill({
      json: {
        hash,
        title: "North",
        stat: 3,
        file_stats: [{ id: 1, path: "North.2020.mkv", length: 9999999 }],
      },
    }),
  );
  await page.route("**/flow/profile", (r) => r.fulfill({ json: profile() }));
  await page.route("**/flow/captions/import**", (r) =>
    r.fulfill({ contentType: "text/vtt", body: text }),
  );
  await page.route("**/flow/v1/captions/choice**", (r) => {
    const q = new URL(r.request().url()).searchParams;
    expect(q.get("hash")).toBe(hash);
    expect(q.get("index")).toBe("1");
    if (r.request().method() === "POST") {
      expect(r.request().postDataJSON()).toMatchObject({
        revision: 2,
        text,
        name: "movie.en.srt",
      });
      saved = true;
      return r.fulfill({ json: profile() });
    }
    expect(q.get("id")).toBe(id);
    return r.fulfill({ contentType: "text/vtt", body: text });
  });
  await page.route("**/flow/playback-link", (r) => {
    grants++;
    return r.fulfill({
      json: { path, expires_at: new Date(Date.now() + 600000).toISOString() },
    });
  });
  await page.route("**/flow/captions/search", (r) => {
    searches++;
    return r.fulfill({ json: [] });
  });
  await page.route("**/flow/captions/attach", (r) => {
    attachments++;
    expect(r.request().postDataJSON()).toEqual({ text, path });
    return r.fulfill({ json: { path: path + "/user-" + id + ".vtt" } });
  });
  await page.goto("/#/torrents");
  const open = page.getByRole("button", { name: "Files / Play", exact: true });
  await open.click();
  await page
    .locator("summary")
    .filter({ hasText: /^Subtitles$/ })
    .first()
    .click();
  await page
    .locator('input[type=file][accept*=".srt"]')
    .first()
    .setInputFiles({
      name: "movie.en.srt",
      mimeType: "text/plain",
      buffer: Buffer.from("1\n00:00:01,000 --> 00:00:03,000\nHello again.\n"),
    });
  await page
    .getByRole("button", { name: "Save and use on all devices" })
    .click();
  await expect(page.getByText(/Saved for this file/)).toBeVisible();
  await page.reload();
  await open.click();
  expect(grants).toBe(0);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(
    page.getByRole("link", { name: "Flow Player · Private", exact: true }),
  ).toHaveAttribute(
    "href",
    /package=io\.github\.gnbk21\.flowplayer\.debug;.*S\.subs\.enable=/,
  );
  expect({ grants, attachments, searches }).toEqual({
    grants: 1,
    attachments: 1,
    searches: 0,
  });
});
