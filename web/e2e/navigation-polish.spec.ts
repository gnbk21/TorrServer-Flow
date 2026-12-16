import { test, expect } from "@playwright/test";
import { upgradeFixture } from "./upgrade-fixture";

for (const [width, skin] of [
  [1366, "aurora"],
  [390, "expressive"],
  [812, "minimal"],
] as const) {
  test(`Navigation and motion at ${width}`, async ({ page }) => {
    await upgradeFixture(page, 3);
    await page.setViewportSize({ width, height: width === 812 ? 375 : 830 });
    await page.addInitScript((skin) => {
      localStorage.setItem("flow.ui.skin", JSON.stringify(skin));
      localStorage.setItem("flow.ui.theme", JSON.stringify("dark"));
      localStorage.setItem("i18nextLng", "en");
    }, skin);
    await page.goto("/");
    await expect(page.locator(".wave-art")).toBeVisible();
    if (process.env.FLOW_CAPTURE) {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({
        path: `../_out/flow161/${process.env.FLOW_CAPTURE}-${width}.png`,
        animations: "disabled",
      });
    }
    const links = page.locator("nav:visible .destination");
    await expect(links).toHaveCount(4);
    await expect(links.first()).toHaveAttribute("aria-current", "page");
    await links.first().focus();
    await page.keyboard.press("ArrowLeft");
    await expect(links.last()).toBeFocused();
    await page.keyboard.press("Home");
    await expect(links.first()).toBeFocused();
    const historyLength = await page.evaluate(() => {
      window.scrollTo(0, document.body.scrollHeight);
      return history.length;
    });
    await links.first().click();
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
    expect(await page.evaluate(() => history.length)).toBe(historyLength);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(page.locator(".wave-halo")).toHaveCSS(
      "animation-name",
      "none",
    );
    await links.first().focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#\/torrents$/);
    await expect(links.nth(1)).toHaveAttribute("aria-current", "page");
    await expect(page.locator("main")).toBeFocused();
    await expect(page.locator(".library-row").first()).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      ),
    ).toBeLessThanOrEqual(1);
  });
}
