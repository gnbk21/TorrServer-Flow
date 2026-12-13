import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { upgradeFixture } from "./upgrade-fixture";

test("overview remembers hidden panels and stops loading their data", async ({
  page,
}) => {
  await upgradeFixture(page, 1);
  await page.goto("/");
  await page.getByText("Customize overview").click();
  const added = page.getByRole("checkbox", { name: "Recently added" });
  await added.uncheck();
  await page.getByRole("checkbox", { name: "Network", exact: false }).uncheck();
  const requested: string[] = [];
  page.on("request", (req) => requested.push(new URL(req.url()).pathname));
  await page.reload();
  await page.getByText("Customize overview").click();
  await expect(added).not.toBeChecked();
  await expect(page.locator(".recent-strip")).toHaveCount(0);
  await expect(
    page.getByRole("checkbox", { name: "Network", exact: false }),
  ).not.toBeChecked();
  expect(requested).not.toContain("/flow/library");
  await added.check();
  await expect(page.locator(".recent-strip")).toBeVisible();
});
test("679 files stay bounded during range changes and numeric search", async ({
  page,
}) => {
  await upgradeFixture(page, 1);
  await page.setViewportSize({ width: 320, height: 720 });
  let grants = 0;
  page.on("request", (req) => {
    if (req.url().includes("playback-link")) grants++;
  });
  await page.route("**/torrents", (r) =>
    r.fulfill({
      json: {
        hash: "0".repeat(40),
        title: "Series",
        stat: 3,
        file_stats: Array.from({ length: 679 }, (_, i) => ({
          id: i + 1,
          path: "Series / S01E" + String(i + 1).padStart(3, "0") + ".mkv",
          length: 10000000,
        })),
      },
    }),
  );
  await page.route("**/viewed", (r) => r.fulfill({ json: [] }));
  await page.goto("/#/torrents");
  await page.getByRole("button", { name: "Files / Play", exact: true }).click();
  const range = page.getByLabel("Episode range");
  await expect(page.locator(".episode-line")).toHaveCount(100);
  const controls = page.locator(".episode-range button");
  expect(
    await controls.evaluateAll(
      (nodes) =>
        new Set(nodes.map((node) => node.getBoundingClientRect().top)).size,
    ),
  ).toBe(1);
  await range.selectOption("6");
  await expect(page.locator(".episode-line")).toHaveCount(79);
  await expect(page.locator(".episode-line").last()).toContainText("679");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Previous page" })
    .click();
  await expect(range).toHaveValue("5");
  await expect(page.locator(".episode-line")).toHaveCount(100);
  expect(grants).toBe(0);
  await page
    .getByRole("dialog")
    .getByRole("textbox", { name: "Search" })
    .fill("200");
  await expect(
    page.getByRole("button", { name: "Play", exact: true }),
  ).toBeVisible();
  await expect(range).toHaveCount(0);
});

const script = readFileSync("../server/web/api/watch.js", "utf8");
const token = "sample_data." + "x".repeat(43);

test("phone handoff checks only the signed grant on expiry", async ({
  page,
}) => {
  const requests: string[] = [];
  await page.route("**/watch", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<h1></h1><p></p><section hidden><select></select><a id="launch"></a><video></video><small></small><button></button><textarea></textarea><time></time></section>',
    }),
  );
  await page.route("**/flow/**", (route) => {
    requests.push(route.request().url());
    return route.fulfill({
      json: { expires: new Date(Date.now() + 60000).toISOString() },
    });
  });
  async function open(path: string) {
    await page.goto("about:blank");
    await page.goto("/watch#" + new URLSearchParams({ path, exp: "1" }));
    await page.addScriptTag({ content: script });
  }
  for (const invalid of [
    ".",
    "..",
    "unsigned",
    token + "/other",
    token + "?other=1",
  ]) {
    await open("/flow/play/" + invalid);
    await expect(page.locator("section")).toBeHidden();
    await expect(page.locator("p")).not.toBeEmpty();
  }
  expect(requests).toEqual([]);
  await open("/flow/play/" + token + "/media.mkv");
  await expect(page.locator("section")).toBeVisible();
  expect(requests).toEqual([
    new URL("/flow/play/" + token + "?lease=1", page.url()).href,
  ]);
  await expect(page.locator("textarea")).toHaveValue(/\/media\.mkv$/);
});
