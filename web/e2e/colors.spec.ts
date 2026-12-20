import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { upgradeFixture } from "./upgrade-fixture";

test("Every fixed palette is selectable", async ({ page }) => {
  await upgradeFixture(page, 1);
  await page.goto("/#/about");
  const html = page.locator("html");
  const view = page.locator("[data-appearance]");
  await view.locator("summary").click();
  await view.getByLabel("Surface style").selectOption("aurora");
  await expect(view.locator("[data-swatch]").first()).toBeVisible();
  for (const chip of await view.locator("[data-swatch]").all()) {
    await chip.click();
    await expect(html).toHaveAttribute(
      "data-palette",
      (await chip.getAttribute("data-swatch"))!,
    );
  }
});

test("Windows accent, wallpaper selection and skin persistence", async ({
  page,
}) => {
  await upgradeFixture(page, 1);
  let accent = "#d4460f";
  await page.route("**/flow/appearance", (route) =>
    route.fulfill({ json: { accent } }),
  );
  await page.goto("/");
  await page.locator(".brand:visible").click();
  await expect(page.locator("#main h1")).toHaveText("About Flow");
  await page.locator("[data-appearance] summary").click();
  const html = page.locator("html");
  await expect(html).toHaveCSS("--flow-seed", accent);
  const view = page.locator("[data-appearance]");
  await view.getByLabel("Surface style").selectOption("aurora");
  await expect(html).toHaveAttribute("data-skin", "aurora");
  await view.locator('[data-swatch="custom"]').click();
  await view.locator(".hex-field").fill("#009152");
  await expect(html).toHaveCSS("--flow-seed", "#009152");
  await view.locator("input[type=file]").setInputFiles({
    name: "bad.png",
    mimeType: "image/png",
    buffer: Buffer.from("1234"),
  });
  await expect(view.getByRole("alert")).toBeVisible();
  const bytes = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#10825f";
    ctx.fillRect(0, 0, 300, 150);
    return canvas.toDataURL().split(",")[1];
  });
  await view.locator("input[type=file]").setInputFiles({
    name: "sea.png",
    mimeType: "image/png",
    buffer: Buffer.from(bytes, "base64"),
  });
  await expect(html).toHaveCSS("--flow-seed", "#10825f");
  await page.reload();
  await expect(html).toHaveAttribute("data-skin", "aurora");
  await expect(html).toHaveCSS("--flow-seed", "#10825f");
  await view.locator("summary").click();
  accent = "#154652";
  await view.locator(".auto-accent").click();
  await expect(html).toHaveCSS("--flow-seed", accent);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(html).toHaveAttribute("data-theme", "dark");
  await view.locator("select").first().selectOption("amoled");
  await expect(page.locator("body")).toHaveCSS(
    "background-color",
    "rgb(0, 0, 0)",
  );
});
for (const [width, scale, lang, skin, mode] of [
  [320, 200, "ru", "minimal", "light"],
  [390, 100, "en", "aurora", "dark"],
  [1440, 100, "en", "aurora", "light"],
] as const)
  test("About and colors fit " + width, async ({ page }, info) => {
    await upgradeFixture(page, 2);
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(
      ({ lang, skin, mode, scale }) => {
        localStorage.setItem("i18nextLng", lang);
        for (const [k, v] of Object.entries({
          skin,
          theme: mode,
          textScale: scale,
          palette: "fern",
        }))
          localStorage.setItem("flow.ui." + k, JSON.stringify(v));
      },
      { lang, skin, mode, scale },
    );
    await page.goto("/#/about");
    await expect(page.locator("#main h1")).toHaveText(
      lang === "ru" ? "О Flow" : "About Flow",
    );
    await page.evaluate(() => document.fonts.ready);
    const fit = async () =>
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBeTruthy();
    await fit();
    await page.screenshot({
      path: info.outputPath("about.png"),
      fullPage: true,
      animations: "disabled",
    });
    if (width < 1024) await page.locator(".mobile-more").click();
    await page.locator("[data-appearance] summary").click();
    await expect(page.locator("[data-swatch=fern]")).toBeVisible();
    await fit();
    expect(
      await page
        .locator("[data-appearance] .panel")
        .evaluate((e) => e.scrollWidth - e.clientWidth),
    ).toBeLessThanOrEqual(1);
    await page.screenshot({
      path: info.outputPath("colors.png"),
      animations: "disabled",
    });
    const audit = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      audit.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
    ).toEqual([]);
  });
