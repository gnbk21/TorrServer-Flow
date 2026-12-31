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
test("automatic posters follow consent in Library and Overview and keep existing art", async ({
  page,
}) => {
  await upgradeFixture(page, 2);
  const title = "NARUTO Shippuuden RAW HDTV";
  const saved = "https://static.tvmaze.com/uploads/images/saved.png";
  const thumb =
    "https://static.tvmaze.com/uploads/images/medium_portrait/3/9413.jpg";
  let requests = 0;
  await page.route("**/flow/library**", (r) =>
    r.fulfill({
      json: {
        items: [
          { hash, title, stat: 3, file_count: 679 },
          { hash: "1".repeat(40), title: "Other S01", poster: saved, stat: 3 },
        ],
        total: 2,
        library_total: 2,
        page: 1,
        limit: 50,
        categories: [],
        sampled_at: new Date().toISOString(),
      },
    }),
  );
  await page.route("https://api.tvmaze.com/**", (r) => {
    requests++;
    expect(new URL(r.request().url()).searchParams.get("q")).toBe(
      "NARUTO Shippuuden",
    );
    return r.fulfill({
      headers: { "Access-Control-Allow-Origin": "*" },
      json: {
        name: "Naruto: Shippūden",
        id: 488,
        image: { medium: thumb, original: thumb },
      },
    });
  });
  await page.route("https://static.tvmaze.com/**", (r) =>
    r.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="15"/>',
    }),
  );
  await page.goto("/#/torrents");
  await expect(page.locator(".library-row img")).toHaveAttribute("src", saved);
  await expect(page.getByText("679 files")).toBeVisible();
  expect(requests).toBe(0);
  await page.addInitScript(() =>
    localStorage.setItem("flow.tvmaze.enabled", "yes"),
  );
  await page.reload();
  await expect(page.locator(".library-row img").first()).toHaveAttribute(
    "src",
    thumb,
  );
  await page.goto("/#/");
  await expect(page.locator(".shelf-link img").first()).toHaveAttribute(
    "src",
    thumb,
  );
  await expect(page.locator(".shelf-link img").last()).toHaveAttribute(
    "src",
    saved,
  );
  expect(requests).toBe(1);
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
      // Headless Chromium may omit the Chrome namespace that the real sender creates.
      body: 'window.chrome ??= {};window.chrome.cast={AutoJoinPolicy:{ORIGIN_SCOPED:"origin"},media:{DEFAULT_MEDIA_RECEIVER_APP_ID:"default",MediaInfo:class{constructor(url){this.url=url}},LoadRequest:class{constructor(info){this.info=info}},GenericMediaMetadata:class{}}};window.cast={framework:{CastContext:{getInstance:()=>({setOptions(){},requestSession:async()=>{},getCurrentSession:()=>window.flowSession??={loadMedia:async r=>{document.body.dataset.receiver=JSON.stringify(r);setTimeout(()=>window.activeMedia={playerState:"PLAYING",media:{contentId:r.info.url}},400)},getMediaSession:()=>window.activeMedia}})}}};window.__onGCastApiAvailable(true)',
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

test("two phone invitations for one movie have independent grants", async ({
  page,
}) => {
  await library(page);
  await page.route("**/torrents", (r) =>
    r.fulfill({
      json: {
        hash,
        title: "Northern Lights (2025)",
        stat: 3,
        file_stats: [
          { id: 1, path: "Extras/Trailer.mp4", length: 4444 },
          { id: 2, path: "Northern Lights 2025.mkv", length: 888888 },
        ],
      },
    }),
  );
  let issued = 0;
  await page.route("**/flow/playback-link", (r) => {
    expect(r.request().postDataJSON()).toMatchObject({
      index: 2,
      kind: "phone",
    });
    return r.fulfill({
      json: {
        path: "/flow/play/movie." + String(++issued),
        id: String(issued),
        expires_at: new Date(Date.now() + 60000).toISOString(),
      },
    });
  });
  await page.goto("/#/series/" + hash);
  await expect(page.locator(".cinema-title")).toContainText("Movie");
  await expect(page.locator(".episode-tools")).toHaveCount(0);
  expect(issued).toBe(0);
  for (const n of [1, 2]) {
    await page
      .locator(".cinema-controls")
      .getByRole("button", { name: "Play on phone" })
      .click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect.poll(() => issued).toBe(n);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
});
test("season actions affect only the selected season and require confirmation", async ({
  page,
}) => {
  await library(page);
  await page.route("**/torrents", (r) =>
    r.fulfill({
      json: {
        hash,
        title: "Blue Sky",
        stat: 3,
        file_stats: ["S01E01", "S01E02", "S02E01"].map((path, i) => ({
          id: i + 1,
          path: path + ".mp4",
          length: 100000,
        })),
      },
    }),
  );
  let body: unknown;
  await page.route("**/flow/profile/completion", (r) => {
    body = r.request().postDataJSON();
    return r.fulfill({ json: {} });
  });
  await page.goto("/#/series/" + hash);
  await page.locator(".episode-tools select").selectOption("1");
  await page.locator(".season-actions summary").click();
  await page.locator(".season-actions details button").first().click();
  expect(body).toBeUndefined();
  await page.locator(".season-actions details button").first().click();
  await expect
    .poll(() => body)
    .toEqual({ hash, indices: [1, 2], completed: true });
});

test("a movie with measured progress restores a single resume action", async ({
  page,
}) => {
  await library(page);
  await page.route("**/torrents", (r) =>
    r.fulfill({
      json: {
        hash,
        title: "Northern Lights (2025)",
        stat: 3,
        file_stats: [
          { id: 2, path: "Northern Lights 2025.mp4", length: 8000000 },
        ],
      },
    }),
  );
  await page.route("**/viewed", (r) =>
    r.fulfill({
      json: [{ hash, file_index: 2, timecode: 1560, duration: 7200 }],
    }),
  );
  await page.goto("/#/series/" + hash);
  await expect(page.locator(".cinema-title progress")).toHaveAttribute(
    "value",
    "1560",
  );
  await expect(
    page
      .locator(".cinema-controls")
      .getByRole("button", { name: "Resume", exact: true }),
  ).toHaveCount(1);
  await expect(page.locator(".season-actions")).toHaveCount(0);
});

test("invalid series identifiers return to the library without loading a player", async ({
  page,
}) => {
  await library(page);
  const lookups: string[] = [];
  page.on("request", (request) => {
    if (
      new URL(request.url()).pathname === "/torrents" &&
      request.postData()?.includes("invalid-id")
    )
      lookups.push(request.url());
  });
  for (const [from, to] of [
    ["series", "torrents"],
    ["tv", "tv"],
  ]) {
    await page.goto("/#/" + from + "/invalid-id");
    await expect.poll(() => new URL(page.url()).hash).toBe("#/" + to);
    await expect(page.locator(".cinema-controls")).toHaveCount(0);
  }
  expect(lookups).toEqual([]);
});
