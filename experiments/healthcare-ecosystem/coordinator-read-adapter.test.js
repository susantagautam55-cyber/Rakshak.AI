"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createCoordinatorReadAdapter } = require("./coordinator-read-adapter");

test("requires both read operations", () => {
  assert.throws(() => createCoordinatorReadAdapter(null), TypeError);
  assert.throws(() => createCoordinatorReadAdapter({ list() {} }), TypeError);
});

test("passes queue pagination through without changing the result", async () => {
  const calls = [];
  const page = { isSimulated: true, items: [], nextCursor: null };
  const adapter = createCoordinatorReadAdapter({
    async list(options) { calls.push(options); return page; },
    async detail() { return null; }
  });
  assert.equal(await adapter.list(), page);
  assert.equal(await adapter.list({ limit: 3, after: "key-1", state: "queued" }), page);
  assert.deepEqual(calls, [
    { limit: 25, after: null, state: null },
    { limit: 3, after: "key-1", state: "queued" }
  ]);
});

test("distinguishes missing details from a found notification", async () => {
  const item = { isSimulated: true, messageId: "demo" };
  const calls = [];
  const adapter = createCoordinatorReadAdapter({
    async list() {},
    async detail(key, limit) { calls.push([key, limit]); return key === "demo" ? item : null; }
  });
  assert.deepEqual(await adapter.detail("missing"), { isSimulated: true, found: false, item: null });
  assert.deepEqual(await adapter.detail("demo", 5), { isSimulated: true, found: true, item });
  assert.deepEqual(calls, [["missing", 50], ["demo", 5]]);
});

test("propagates read failures rather than reporting missing data", async () => {
  const failure = new Error("read failed");
  const adapter = createCoordinatorReadAdapter({
    async list() { throw failure; },
    async detail() { throw failure; }
  });
  await assert.rejects(adapter.list(), failure);
  await assert.rejects(adapter.detail("demo"), failure);
});
