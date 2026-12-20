import { test, expect } from "@playwright/test";
import { upgradeFixture } from "./upgrade-fixture";

for (const [width, skin, theme] of [
  [320, "minimal", "light"],
  [390, "aurora", "dark"],
  [1280, "expressive", "amoled"],
] as const) {
  test(`Settings switches · ${skin} ${width}`, async ({ page }, info) => {
    await upgradeFixture(page, 2);
    await page.setViewportSize({ width, height: 850 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(
      ({ skin, theme }) => {
        localStorage.setItem("flow.ui.skin", JSON.stringify(skin));
        localStorage.setItem("flow.ui.theme", JSON.stringify(theme));
        localStorage.setItem("i18nextLng", "en");
      },
      { skin, theme },
    );
    await page.goto("/#/settings");
    const control = page.getByRole("switch", {
      name: /Show advanced settings/,
    });
    await expect(control).toBeVisible();
    await expect(page.getByRole("checkbox")).toHaveCount(0);
    const thumb = () =>
      control.evaluate(
        (node) =>
          getComputedStyle(node.nextElementSibling!, "::before").transform,
      );
    const before = await thumb();
    await control.press("Space");
    await expect(control).toBeChecked();
    await expect.poll(thumb).not.toBe(before);
    await expect(control).toBeFocused();
    await expect(control).toHaveCSS("width", "52px");
    await expect(control).toHaveCSS("height", "44px");
    await expect(
      page.locator(".field.panel [role=switch]").first(),
    ).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    if (process.env.FLOW_CAPTURE)
      await page.screenshot({
        path: info.outputPath("settings.png"),
        animations: "disabled",
      });
    await control.locator("xpath=ancestor::label").click();
    await expect(control).not.toBeChecked();
  });
}
