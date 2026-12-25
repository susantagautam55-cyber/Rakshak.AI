"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createCoordinatorBrowserClient } = require("./coordinator-browser-client");

test("builds queue and detail requests with encoded values", async () => {
  const calls = [];
  const client = createCoordinatorBrowserClient(async (url, options) => {
    calls.push([url, options]);
    return { ok: true, status: 200, async json() { return { isSimulated: true }; } };
  });
  await client.list({ limit: 3, after: "a b", state: "queued" });
  await client.detail("demo/key", 7);
  assert.equal(calls[0][0], "/preview/coordinator/notifications?limit=3&after=a+b&state=queued");
  assert.equal(calls[1][0], "/preview/coordinator/notifications/demo%2Fkey?limit=7");
  assert.equal(calls[0][1].method, "GET");
});

test("missing detail is distinct from a failed read", async () => {
  const client = createCoordinatorBrowserClient(async () => ({ ok: false, status: 404 }));
  assert.deepEqual(await client.detail("missing"), { isSimulated: true, found: false, item: null });
  await assert.rejects(client.list(), /read failed/);
});

test("rejects non-simulated responses and invalid configuration", async () => {
  assert.throws(() => createCoordinatorBrowserClient(null), TypeError);
  assert.throws(() => createCoordinatorBrowserClient(async () => {}, "//example.com"), TypeError);
  const client = createCoordinatorBrowserClient(async () => ({ ok: true, async json() { return { isSimulated: false }; } }));
  await assert.rejects(client.list(), /simulated/);
  await assert.rejects(client.detail(""), TypeError);
});
