import { test, expect } from "@playwright/test";
import { upgradeFixture } from "./upgrade-fixture";

test("overview limits oversized pages and keeps the last title reachable", async ({
  page,
}) => {
  await upgradeFixture(page);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  const cards = page.locator(".recent-strip a");
  await expect(cards).toHaveCount(6);
  await cards.last().focus();
  await expect(cards.last()).toBeInViewport();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.locator(".shelf-heading a").click();
  await expect(page).toHaveURL(/#\/torrents/);
});
