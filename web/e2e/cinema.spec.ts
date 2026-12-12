import { test, expect, type Page } from "@playwright/test";
import { upgradeFixture } from "./upgrade-fixture";
const hash = "0".repeat(40);
async function library(page: Page) {
  await upgradeFixture(page, 2);
  await page.route("**/torrents", (route) =>
    route.fulfill({
      json: {
        hash,
        title: "Blue Sky S01",
        stat: 3,
        file_stats: [1, 2, 3].map((id) => ({
          id,
          path: "Blue Sky S01E0" + id + ".mp4",
          length: 100000,
        })),
      },
    }),
  );
  await page.route("**/viewed", (route) =>
    route.fulfill({
      json: [
        { hash, file_index: 1, completed: true },
        {
          hash,
          file_index: 2,
          timecode: 87,
          position_updated_at: "2026-12-10",
        },
      ],
    }),
  );
}
test("series picks the personal resume target and gates artwork by consent", async ({
  page,
}) => {
  await library(page);
  let queries = 0;
  await page.route("https://api.tvmaze.com/**", (r) => {
    queries++;
    expect(new URL(r.request().url()).searchParams.get("q")).toBe("Blue Sky");
    return r.fulfill({
      headers: { "Access-Control-Allow-Origin": "*" },
      json: {
        name: "Blue Sky",
        id: 1,
        image: {
          original: "https://static.tvmaze.com/uploads/images/test.png",
        },
      },
    });
  });
  await page.route("https://static.tvmaze.com/**", (r) => r.abort());
  await page.goto("/#/series/" + hash);
  await expect(page.locator(".cinema-title")).toContainText("S01E02");
  await expect(
    page.locator(".cinema-controls .flow-button-primary"),
  ).toHaveCount(1);
  expect(queries).toBe(0);
  await page.locator(".art-options summary").click();
  await page.locator(".art-options input").check();
  await expect(page.getByText("TVmaze · Blue Sky")).toBeVisible();
  expect(queries).toBe(1);
  await page.locator(".cinema-episodes button").last().click();
  await expect(page.locator(".cinema-title")).toContainText("S01E03");
});
test("TV direction, select and Back work without a mouse", async ({ page }) => {
  await library(page);
  await page.goto("/#/tv");
  await expect(page.locator(".tv-grid a").first()).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(page.locator(".tv-grid a").last()).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator(".cinema-title")).toBeVisible();
  const search = page.locator(".series-page input:not([type=checkbox])");
  await search.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(search).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(search).not.toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.locator(".tv-grid")).toBeVisible();
});
test("Cast sender waits for consent and loads an expiring link at the saved position", async ({
  page,
}) => {
  await library(page);
  const stamp = new Date().toISOString();
  await page.route("**/flow/network", (r) =>
    r.fulfill({
      json: {
        state: "ADDRESS_READY",
        connectivity: "ONLINE",
        addresses: ["192.168.1.8"],
        checked_at: stamp,
        changed_at: stamp,
        next_check_seconds: 15,
        reannounce_count: 0,
      },
    }),
  );
  let sdk = 0,
    grants = 0;
  await page.route("**/flow/playback-link", (r) => {
    expect(r.request().postDataJSON()).toMatchObject({
      hash,
      index: 2,
      kind: "cast",
    });
    grants++;
    return r.fulfill({
      json: {
        path: "/flow/play/fixture.signed",
        expires_at: new Date(Date.now() + 60000).toISOString(),
      },
    });
  });
  await page.route("https://www.gstatic.com/cv/js/sender/**", (r) => {
    sdk++;
    return r.fulfill({
      contentType: "application/javascript",
      body: 'window.chrome.cast={AutoJoinPolicy:{ORIGIN_SCOPED:"origin"},media:{DEFAULT_MEDIA_RECEIVER_APP_ID:"default",MediaInfo:class{constructor(url){this.url=url}},LoadRequest:class{constructor(info){this.info=info}},GenericMediaMetadata:class{}}};window.cast={framework:{CastContext:{getInstance:()=>({setOptions(){},requestSession:async()=>{},getCurrentSession:()=>({loadMedia:async r=>document.body.dataset.receiver=JSON.stringify(r)})})}}};window.__onGCastApiAvailable(true)',
    });
  });
  await page.goto("/#/series/" + hash);
  const button = page.getByRole("button", { name: "Chromecast", exact: true });
  await expect(button).toBeVisible();
  expect(sdk).toBe(0);
  await button.click();
  expect(grants).toBe(0);
  await page.getByRole("button", { name: "Choose Chromecast" }).click();
  await expect(
    page.getByRole("button", { name: "Stop casting" }),
  ).toBeVisible();
  const sent = JSON.parse(
    (await page.locator("body").getAttribute("data-receiver"))!,
  );
  expect(sent.currentTime).toBe(87);
  expect(new URL(sent.info.url).hostname).toBe("192.168.1.8");
  expect(new URL(sent.info.url).pathname).toBe("/flow/play/fixture.signed");
  expect(grants).toBe(1);
});
