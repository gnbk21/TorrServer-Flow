import { chromium } from "@playwright/test";
import { existsSync } from "node:fs";
import assert from "node:assert/strict";
const [url, hash, idx] = process.argv.slice(2);
assert.equal(new URL(url).hostname, "127.0.0.1");
const index = Number(idx);
const browser = await chromium.launch({
  ...(existsSync(chromium.executablePath()) ? {} : { channel: "chrome" }),
});
try {
  async function client() {
    const ctx = await browser.newContext({
      httpCredentials: { username: "fixture", password: "local-fixture-only" },
      serviceWorkers: "block",
    });
    const page = await ctx.newPage();
    await page.goto(url + "/flow/v1/capabilities");
    return async (path, data, expected = 200) =>
      page.evaluate(
        async ({ path, data, expected }) => {
          const r = await fetch("/flow/v1/" + path, {
            method: data ? (path === "progress" ? "PUT" : "POST") : "GET",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(data),
          });
          if (r.status !== expected) throw Error(path + " " + r.status);
          return await r.json();
        },
        { path, data, expected },
      );
  }
  const a = await client(),
    b = await client();
  const first = await a("sessions", { hash, index }, 201);
  assert.equal(first.progress.position_ms, 2537000);
  const send = (
    request,
    s,
    sequence,
    event,
    position_ms,
    expected_revision,
    status = 200,
  ) =>
    request(
      "progress",
      {
        session_id: s.session_id,
        sequence,
        event,
        position_ms,
        duration_ms: 7200000,
        expected_revision,
      },
      status,
    );
  await send(a, first, 1, "playing", 2537000, first.progress.revision);
  const second = await b("sessions", { hash, index }, 201);
  const rev = second.progress.revision;
  await send(b, second, 1, "playing", 2537000, rev);
  await send(b, second, 2, "seeked", 2220000, rev + 1);
  await send(b, second, 3, "pause", 2220000, rev + 2);
  await send(a, first, 2, "exit", 2570000, rev, 409);
  const saved = await a("progress?hash=" + hash + "&index=" + index);
  assert.equal(saved.position_ms, 2220000);
  console.log(
    "PASS two browser contexts, pause at 42:17, rewind to 37:00, stale exit rejected",
  );
} finally {
  await browser.close();
}
