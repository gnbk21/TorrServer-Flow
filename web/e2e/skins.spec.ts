import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { upgradeFixture } from "./upgrade-fixture";

async function setup(
  page: Page,
  skin: string,
  width: number,
  theme: string,
  scale = 100,
) {
  await upgradeFixture(page, 3);
  await page.setViewportSize({ width, height: width === 812 ? 375 : 900 });
  await page.addInitScript(
    ({ skin, theme, scale }) => {
      for (const [key, value] of Object.entries({
        skin,
        theme,
        palette: "iris",
        glass: "on",
        textScale: scale,
      }))
        localStorage.setItem("flow.ui." + key, JSON.stringify(value));
      localStorage.setItem("i18nextLng", scale === 200 ? "ru" : "en");
    },
    { skin, theme, scale },
  );
  await page.route("**/viewed", (r) => r.fulfill({ json: [] }));
  await page.route("**/torrents", (r) =>
    r.fulfill({
      json: {
        hash: "0".repeat(40),
        title: "North Shore",
        stat: 3,
        file_stats: [1, 2, 3].map((id) => ({
          id,
          path: "North Shore S01E0" + id + ".mp4",
          length: 123456,
        })),
      },
    }),
  );
}
async function checkLayout(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await expect
    .poll(
      () =>
        page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      { message: "Horizontal overflow on " + page.url() },
    )
    .toBeLessThanOrEqual(1);
}
for (const skin of ["aurora", "minimal"]) {
  for (const [width, scale, theme] of [
    [320, 200, "dark"],
    [360, 100, "light"],
    [390, 100, "dark"],
    [412, 100, "amoled"],
    [768, 100, "light"],
    [812, 100, "dark"],
    [1024, 100, "dark"],
    [1440, 100, "light"],
    [1920, 100, "dark"],
  ] as const) {
    test(skin + " layout " + width, async ({ page, browserName }, info) => {
      await setup(page, skin, width, theme, scale);
      await page.goto("/");
      const wave = page.locator(".overview-start .wave-art");
      await expect(wave).toBeVisible();
      await checkLayout(page);
      if (skin === "minimal")
        await expect(page.locator("#language")).toHaveCSS(
          "border-radius",
          "4px",
        );
      if (width === 1440) {
        await page.getByRole("button", { name: "Recent handoffs" }).click();
        await expect(wave).toHaveCSS("position", "absolute");
      }
      await wave.click();
      await expect(page).toHaveURL(/#\/torrents/);
      await expect(page.locator(".library-row").first()).toBeVisible();
      await checkLayout(page);
      for (const [route, ready] of [
        ["/add", ".add-hero"],
        ["/settings", "[role=tab]"],
        ["/about", ".about-banner"],
        ["/series/" + "0".repeat(40), ".cinema-controls"],
        ["/tv", ".tv-grid a"],
      ]) {
        await page.goto("/#" + route);
        await expect(page.locator(ready).first()).toBeVisible();
        await checkLayout(page);
        if (browserName === "chromium" && [390, 1440].includes(width))
          await page.screenshot({
            path: info.outputPath(route.split("/")[1] + ".png"),
            animations: "disabled",
          });
      }
    });
  }
  for (const theme of ["light", "dark"]) {
    test(skin + " readability " + theme, async ({ page }, info) => {
      // Six full accessibility scans share one test deadline on hosted
      // runners. Keep all individual action and assertion timeouts intact.
      test.setTimeout(60_000);
      await setup(page, skin, theme === "dark" ? 390 : 1440, theme);
      for (const route of [
        "/",
        "/add",
        "/settings",
        "/about",
        "/torrents",
        "/series/" + "0".repeat(40),
      ]) {
        await page.goto("/#" + route);
        await page.locator("main h1").waitFor();
        await page.locator("#main").evaluate(async (root) =>
          Promise.all(
            root
              .getAnimations({ subtree: true })
              .filter((a) => a.effect?.getTiming().iterations !== Infinity)
              .map((a) => a.finished.catch(() => {})),
          ),
        );
        const audit = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
          .analyze();
        expect
          .soft(
            audit.violations.map((v) => [
              v.id,
              v.nodes.slice(0, 3).map((n) => [n.target, n.failureSummary]),
            ]),
            route,
          )
          .toEqual([]);
      }
      await page.keyboard.press("Control+k");
      const modal = page.getByRole("dialog");
      await expect(modal).toBeVisible();
      await page.screenshot({
        path: info.outputPath("dialog.png"),
        animations: "disabled",
      });
      const bounds = await modal.boundingBox();
      expect(bounds!.x).toBeGreaterThanOrEqual(-1);
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(
        page.viewportSize()!.width + 1,
      );
      await page.keyboard.press("Escape");
      await expect(modal).toBeHidden();
    });
  }
}
test("Aurora glass obeys display preferences and saves its setting", async ({
  page,
}) => {
  await setup(page, "aurora", 1440, "light");

  await page.goto("/");
  const bar = page.locator(".flow-shell>div>header");
  const filter = () =>
    bar.evaluate((el) => getComputedStyle(el).backdropFilter);
  await page.locator("[data-appearance] summary").click();
  const glass = page.getByLabel("Glass effects");
  await expect(glass).toHaveValue("on");
  if (
    await page.evaluate(
      () =>
        CSS.supports("backdrop-filter", "blur(1px)") &&
        matchMedia(
          "(forced-colors:none) and (prefers-contrast:no-preference) and (prefers-reduced-motion:no-preference)",
        ).matches,
    )
  )
    expect(await filter()).toContain("blur");
  await glass.selectOption("off");
  await expect.poll(filter).toBe("none");
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem("flow.ui.glass")))
    .toBe(JSON.stringify("off"));
  await glass.selectOption("auto");
  if (
    await page.evaluate(
      () => matchMedia("(prefers-reduced-transparency: reduce)").matches,
    )
  )
    await expect.poll(filter).toBe("none");
  await glass.selectOption("on");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(filter).toBe("none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page
    .getByRole("combobox", { name: "Theme", exact: true })
    .selectOption("amoled");
  await expect.poll(filter).toBe("none");
  await expect(page.locator("body")).toHaveCSS(
    "background-color",
    "rgb(0, 0, 0)",
  );
});
