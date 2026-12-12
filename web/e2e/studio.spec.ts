import { test, expect } from "@playwright/test";
import { upgradeFixture } from "./upgrade-fixture";

test("connection proof resets with the address and denied origins need review", async ({
  page,
}) => {
  await upgradeFixture(page, 1);
  const origin = "https://cf.lampa.mx";
  const proof = {
    id: "a".repeat(24),
    token: "b".repeat(24),
    expires_at: new Date(Date.now() + 300000).toISOString(),
    different_client: true,
    evidence: [
      {
        at: new Date().toISOString(),
        code: "MANAGEMENT_ORIGIN_DENIED",
        origin,
      },
    ],
  };
  await page.route("**/flow/pairing", (route) =>
    route.fulfill({
      json: {
        schema_version: 1,
        proof,
        startup: { listeners_ready: true, engine_ready: true },
        advertised_addresses: ["192.168.1.2"],
        listener_addresses: [""],
        auth_required: true,
      },
    }),
  );
  await page.route("**/flow/pairing/status/*", (route) =>
    route.fulfill({ json: proof }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Connect phone" }).click();
  const address = page.getByLabel("Manual server address");
  await address.fill("http://192.168.1.2:8091");
  const create = page.getByRole("button", { name: "Create connection proof" });
  await create.click();
  const review = page.getByRole("button", { name: "Review app access" });
  await expect(review).toBeVisible();
  await address.fill("http://192.168.1.3:8091");
  await expect(review).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Copy proof URL" }),
  ).toHaveCount(0);
  await create.click();
  await review.click();
  await expect(page.getByText(origin, { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Apply settings", exact: true }),
  ).toBeHidden();
  await page.getByRole("button", { name: "Add to draft" }).click();
  await expect(
    page.getByRole("button", { name: "Apply settings", exact: true }),
  ).toBeVisible();
});
test("Pro handoff keeps signed URL selectable on clipboard denial", async ({
  page,
}) => {
  await upgradeFixture(page, 1);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "userAgent", { value: "Android" });
    Object.defineProperty(navigator, "clipboard", { value: undefined });
    document.execCommand = () => false;
  });
  await page.route("**/torrents", (r) =>
    r.fulfill({
      json: {
        hash: "0".repeat(40),
        title: "Fixture",
        stat: 3,
        file_stats: [
          { id: 1, path: "Episode 057-058 RAW.mkv", length: 10000000 },
        ],
      },
    }),
  );
  await page.route("**/viewed", (r) => r.fulfill({ json: [] }));
  await page.route("**/flow/playback-link", (r) =>
    r.fulfill({
      json: {
        path: "/flow/play/example.signed",
        expires_at: new Date(Date.now() + 600000).toISOString(),
      },
    }),
  );
  await page.goto("/#/torrents");
  await page.getByRole("button", { name: "Files / Play", exact: true }).click();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  const pro = page.getByRole("link", { name: "Just Player Pro", exact: true });
  await expect(pro).toHaveAttribute(
    "href",
    /intent:.*example\.signed.*package=app\.justplayerpro\.android;/,
  );
  const href = await pro.getAttribute("href");
  expect(decodeURIComponent(href!)).toContain("/watch#");
  await page.getByRole("button", { name: "Copy stream URL" }).click();
  await expect(page.getByText(/Automatic copying failed/)).toBeVisible();
  const field = page.locator("textarea[readonly]").last();
  await expect(field).toHaveValue(/flow\/play\/example\.signed/);
  await field.focus();
  expect(
    await field.evaluate(
      (e: HTMLTextAreaElement) =>
        e.selectionEnd - e.selectionStart === e.value.length,
    ),
  ).toBe(true);
});
