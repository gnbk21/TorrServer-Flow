import { test, expect } from "@playwright/test";
import { upgradeFixture } from "./upgrade-fixture";

test("idle tracker and a blocked console are distinct from a network failure", async ({
  page,
}) => {
  await upgradeFixture(page, 1);
  await page.setViewportSize({ width: 320, height: 740 });
  const now = new Date().toISOString();
  await page.route("**/flow/network", (route) =>
    route.fulfill({
      json: {
        state: "ADDRESS_READY",
        connectivity: "INTERNET_WAIT",
        addresses: ["192.168.1.5"],
        checked_at: now,
        changed_at: now,
        next_check_seconds: 15,
        reannounce_count: 0,
      },
    }),
  );
  await page.route("**/runtime/status", (route) =>
    route.fulfill({
      json: {
        dlna_enabled: false,
        bonjour_enabled: false,
        friendly_name: "Flow",
        webdav_enabled: false,
        webdav_path: "/dav",
        fuse_path: "",
        fuse_enabled: false,
        bt: { active_streams: 0, torrent_count: 0, torrents: [] },
        console: {
          capacity: 256,
          pending: 256,
          delayed: true,
          dropped: 17,
          errors: 0,
        },
      },
    }),
  );
  await page.goto("/");
  await expect(page.getByText(/Console output is delayed/)).toBeVisible();
  await expect(page.getByText(/Skipped 17/)).toBeVisible();
  await expect(
    page.getByText(/Waiting for a tracker reply is normal/),
  ).toBeVisible();
  await expect(page.getByText(/INTERNET_WAIT|ADDRESS_READY/)).toHaveCount(0);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
});

test("LAN legacy clipboard stays in the active dialog and respects a changed port", async ({
  page,
}) => {
  await upgradeFixture(page, 1);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: undefined });
    document.execCommand = (command) => {
      const target = document.activeElement;
      if (
        command !== "copy" ||
        !(target instanceof HTMLTextAreaElement) ||
        !target.closest('[role="dialog"]')
      )
        return false;
      document.body.dataset.copied = target.value.slice(
        target.selectionStart,
        target.selectionEnd,
      );
      return true;
    };
  });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Connect phone", exact: true })
    .first()
    .click();
  const modal = page.getByRole("dialog");
  const field = modal.locator('input[placeholder*="192.168.1.2"]');
  await field.fill("http://192.168.1.5:8091");
  const copy = modal.getByRole("button", { name: "Copy Lampa address" });
  await copy.click();
  await expect(page.locator("body")).toHaveAttribute(
    "data-copied",
    "http://192.168.1.5:8091",
  );
  await expect(copy).toBeFocused();
  await expect(modal.getByText("Copied", { exact: true })).toBeVisible();
  await field.fill("http://192.168.1.5:8092");
  await expect(modal.getByText("Copied", { exact: true })).toHaveCount(0);
});
