import { test, expect } from "@playwright/test";
import { upgradeFixture } from "./upgrade-fixture";
import { writeFile } from "node:fs/promises";

for (const width of [390, 1440])
  for (const skin of ["aurora", "minimal"]) {
    test(skin + " scroll at " + width, async ({ page }, info) => {
      await upgradeFixture(page, 5000);
      await page.setViewportSize({ width, height: 860 });
      await page.addInitScript(
        ({ skin, width }) => {
          for (const [key, value] of Object.entries({
            skin,
            palette: "iris",
            glass: "on",
            theme: width < 500 ? "dark" : "light",
          }))
            localStorage.setItem("flow.ui." + key, JSON.stringify(value));
          localStorage.setItem("i18nextLng", "en");
        },
        { skin, width },
      );
      await page.goto("/");
      await page.locator(".wave-art").waitFor();
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({
        path: info.outputPath("overview.png"),
        animations: "disabled",
      });
      await page.goto("/#/torrents");
      await page.locator(".library-row").first().waitFor();
      await page.locator(".library-row").first().scrollIntoViewIfNeeded();
      await page.screenshot({
        path: info.outputPath("library.png"),
        animations: "disabled",
      });
      const result = await page.evaluate(async () => {
        const layers = Array.from(document.querySelectorAll("body *"))
          .filter(
            (el) =>
              getComputedStyle(el).backdropFilter !== "none" &&
              el.getClientRects().length,
          )
          .map((el) => el.tagName);
        const next = () =>
          new Promise<number>((resolve) => requestAnimationFrame(resolve));
        const times: number[] = [];
        const start = window.scrollY;
        const travel = Math.min(
          document.documentElement.scrollHeight - innerHeight - start,
          2400,
        );
        for (let round = 0; round < 3; round++) {
          let previous = await next();
          for (let i = 1; i <= 60; i++) {
            window.scrollTo(0, start + travel * (1 - Math.abs(i - 30) / 30));
            const now = await next();
            if (round > 0) times.push(now - previous);
            previous = now;
          }
        }
        times.sort((a, b) => a - b);
        return {
          travel,
          layers,
          rows: document.querySelectorAll(".library-row").length,
          median: times[60],
          p95: times[113],
          over50: times.filter((t) => t > 50).length,
        };
      });
      expect(result.travel).toBeGreaterThan(0);
      expect(result.layers.length).toBeLessThanOrEqual(2);
      console.log("scroll", JSON.stringify({ skin, width, ...result }));
      await writeFile(info.outputPath("scroll.json"), JSON.stringify(result));
    });
  }
