import { test, expect, type Page } from "@playwright/test";
import { upgradeFixture } from "./upgrade-fixture";

async function openRecent(page: Page) {
  await page.route("**/flow/recent", (route) =>
    route.fulfill({
      json: {
        schema_version: 1,
        enabled: true,
        read_only: false,
        items: [
          {
            title: "Evening session",
            file_path: "Series / Episode 054.mkv",
            file_index: 1,
            hash: "0".repeat(40),
            last_opened_at: new Date().toISOString(),
          },
        ],
      },
    }),
  );
  await page.route("**/flow/playback-link", (route) =>
    route.fulfill({
      json: {
        path: "/flow/play/example.signed",
        expires_at: new Date(Date.now() + 3600000).toISOString(),
      },
    }),
  );
  await page.goto("/");
}

for (const width of [390, 1440]) {
  test(
    "playback panels keep their anchor from the first frame at " + width,
    async ({ page }, info) => {
      await page.setViewportSize({ width, height: 850 });
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await upgradeFixture(page, 1);
      await openRecent(page);
      await page.addStyleTag({
        content:
          ".flow-dialog[data-state=open],.flow-scrim[data-state=open]{animation-play-state:paused!important}",
      });
      for (const name of ["Choose player", "Share"]) {
        const opener = page.getByRole("button", { name, exact: true }).first();
        await opener.click();
        const dialog = page.getByRole("dialog", { name, exact: true });
        await expect(dialog.locator("textarea")).toBeVisible();
        const frames = await dialog.evaluate((el) => {
          const animations = el.getAnimations();
          return [0, 0.25, 0.6, 1].map((fraction) => {
            for (const a of animations)
              a.currentTime = Number(a.effect?.getTiming().duration) * fraction;
            const r = el.getBoundingClientRect();
            return {
              x: r.x + r.width / 2,
              y: r.y + r.height / 2,
              bottom: r.bottom,
              animated: animations.length,
            };
          });
        });
        await info.attach(name, {
          body: JSON.stringify(frames),
          contentType: "application/json",
        });
        for (const frame of frames) {
          expect(frame.animated).toBeGreaterThan(0);
          expect(Math.abs(frame.x - width / 2)).toBeLessThan(1);
          expect(
            Math.abs(width === 390 ? frame.bottom - 850 : frame.y - 425),
          ).toBeLessThan(1);
        }
        await page
          .locator(".flow-scrim")
          .evaluate((el) => el.getAnimations().forEach((a) => a.finish()));
        await page.screenshot({ path: info.outputPath(name + ".png") });
        await page.keyboard.press("Escape");
        await expect(dialog).toHaveCount(0);
        await expect(opener).toBeFocused();
      }
    },
  );
}
for (const width of [390, 1440]) {
  test("language and appearance popup at " + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 850 });
    await upgradeFixture(page, 1);
    await page.goto("/");
    const more = page.locator(".mobile-more");
    if (width < 1024) await more.click();
    const language = page.locator("#language");
    await language.click();
    const custom = await language.evaluate(
      (s) => getComputedStyle(s).appearance === "base-select",
    );
    if (custom) {
      await expect(page.locator("#language:open")).toHaveCount(1);
      await expect
        .poll(() =>
          language.evaluate(
            (s) => getComputedStyle(s, "::picker(select)").opacity,
          ),
        )
        .toBe("1");
      await page.screenshot({ path: info.outputPath("languages.png") });
      await page.keyboard.press("Escape");
      await expect(language).toBeFocused();
      await expect
        .poll(() =>
          language.evaluate(
            (s) => getComputedStyle(s, "::picker(select)").opacity,
          ),
        )
        .toBe("0");
      if (width < 1024)
        await expect(more).toHaveAttribute("aria-expanded", "true");
    } else await page.keyboard.press("Escape");
    await language.selectOption("ru");
    await expect(page.locator("#main h1")).not.toHaveText("Overview");
    await expect(language).toHaveValue("ru");
    const summary = page.locator("[data-appearance] summary");
    await summary.click();
    const theme = page.locator("[data-appearance] select").first();
    await theme.selectOption("dark");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      )
      .toBe(true);
    await page.screenshot({
      path: info.outputPath("appearance.png"),
      animations: "disabled",
    });
    await page.keyboard.press("Escape");
    await expect(summary).toBeFocused();
    await expect(theme).toBeHidden();
    if (width < 1024) {
      await page.keyboard.press("Escape");
      await expect(more).toBeFocused();
      await more.click();
    }
    await summary.click();
    await page.locator(".brand:visible").first().click();
    await expect(theme).toBeHidden();
    if (width < 1024)
      await expect(more).toHaveAttribute("aria-expanded", "false");
  });
}
for (const reduced of ["system", "preference"]) {
  test("dropdown motion honors " + reduced, async ({ page }) => {
    await upgradeFixture(page, 1);
    if (reduced === "system")
      await page.emulateMedia({ reducedMotion: "reduce" });
    else
      await page.addInitScript(() =>
        localStorage.setItem("flow.ui.motion", JSON.stringify("reduce")),
      );
    await page.goto("/");
    await page.locator("[data-appearance] summary").click();
    expect(
      await page
        .locator("[data-appearance] .panel")
        .evaluate((el) => getComputedStyle(el).animationName),
    ).toBe("none");
    const language = page.locator("#language");
    const durations = await language.evaluate((el) =>
      getComputedStyle(el).appearance === "base-select"
        ? ["::picker(select)", "::picker-icon"].map(
            (p) => getComputedStyle(el, p).transitionDuration,
          )
        : [],
    );
    expect(durations.every((duration) => duration === "0s")).toBe(true);
  });
}

test("enlarged menus stay within the viewport and support pointer selection", async ({
  page,
}) => {
  await upgradeFixture(page, 1);
  await page.addInitScript(() => {
    localStorage.setItem("flow.ui.textScale", "200");
    localStorage.setItem("i18nextLng", "en");
  });
  await page.goto("/");
  for (const width of [320, 1024, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    const more = page.locator(".mobile-more");
    if (await more.isVisible()) await more.click();
    const lang = page.locator("#language");
    if (
      width === 320 &&
      (await lang.evaluate(
        (el) => getComputedStyle(el).appearance === "base-select",
      ))
    ) {
      await lang.click();
      await page.locator("#language option[value=ru]").click();
      await expect(lang).toHaveValue("ru");
    }
    const summary = page.locator("[data-appearance] summary");
    await summary.click();
    const panel = page.locator("[data-appearance] .panel");
    await expect(panel).toBeVisible();
    await expect
      .poll(() =>
        panel.evaluate((el) => {
          const b = el.getBoundingClientRect();
          return (
            b.left >= 0 &&
            b.right <= innerWidth + 1 &&
            document.documentElement.scrollWidth <= innerWidth + 1
          );
        }),
      )
      .toBe(true);
    await page.keyboard.press("Escape");
    if (await more.isVisible()) await page.keyboard.press("Escape");
  }
});

test("dismissing the phone panel cannot consume a quick Share click", async ({
  page,
}) => {
  await upgradeFixture(page, 1);
  // A phone link requires a LAN address. Loopback-only servers no longer
  // offer to share a PC-local stream URL from this panel.
  await page.route("**/flow/network", (route) => {
    const now = new Date().toISOString();
    return route.fulfill({ json: {
      state: "ADDRESS_READY", connectivity: "ONLINE", addresses: ["192.168.1.5"],
      checked_at: now, changed_at: now, next_check_seconds: 15, reannounce_count: 0,
    } });
  });
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "share", { value: async () => {} }),
  );
  await openRecent(page);
  await page
    .getByRole("button", { name: "Play on phone", exact: true })
    .click();
  await expect(
    page
      .getByRole("dialog")
      .getByRole("button", { name: "Share", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: "Share", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Copy stream URL", exact: true }),
  ).toBeVisible();
});
