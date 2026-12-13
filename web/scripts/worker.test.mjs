import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

test("worker activation requires the sole local window and explicit consent", async () => {
  const origin = "https://flow.test";
  let handler,
    pending,
    activated = 0;
  const replies = [];
  const source = {
    id: "main",
    postMessage: (message) => replies.push(message),
  };
  let windows = [source];
  const self = {
    location: { origin },
    addEventListener: (type, fn) => {
      if (type === "message") handler = fn;
    },
    skipWaiting: () => {
      activated++;
    },
    clients: { matchAll: async () => windows },
  };
  runInNewContext(
    readFileSync(new URL("./worker.js", import.meta.url), "utf8"),
    { self, version: "fixture", assets: [] },
  );
  const send = async (from, data = "activate-flow") => {
    pending = undefined;
    handler({
      origin: from,
      source,
      data,
      waitUntil: (p) => {
        pending = p;
      },
    });
    await pending;
  };
  await send("https://other.test");
  await send("");
  await send(origin, "ignored");
  assert.equal(activated, 0);
  assert.deepEqual(replies, []);
  windows = [source, { id: "another" }];
  await send(origin);
  assert.deepEqual(replies, ["flow-other-tabs"]);
  assert.equal(activated, 0);
  windows = [source];
  await send(origin);
  assert.equal(activated, 1);
});
