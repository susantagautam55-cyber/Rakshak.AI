"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createCoordinatorReadHandlers } = require("./coordinator-read-handlers");

function response() {
  return { code: 200, body: null, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
}

test("queue handler forwards pagination and filter", async () => {
  let options;
  const handlers = createCoordinatorReadHandlers({
    async list(value) { options = value; return { isSimulated: true, items: [], nextCursor: null }; },
    async detail() {}
  });
  const res = response();
  await handlers.list({ query: { limit: "4", after: "key", state: "queued" } }, res, assert.fail);
  assert.deepEqual(options, { limit: 4, after: "key", state: "queued" });
  assert.equal(res.body.isSimulated, true);
});

test("invalid query options do not call the adapter", async () => {
  const handlers = createCoordinatorReadHandlers({ async list() { assert.fail(); }, async detail() { assert.fail(); } });
  for (const query of [{ limit: "101" }, { limit: "1.5" }, { after: [] }, { state: "unknown" }]) {
    const res = response();
    await handlers.list({ query }, res, assert.fail);
    assert.equal(res.code, 400);
  }
  const res = response();
  await handlers.detail({ query: {}, params: { key: "" } }, res, assert.fail);
  assert.equal(res.code, 400);
});

test("detail distinguishes missing and found records", async () => {
  const handlers = createCoordinatorReadHandlers({
    async list() {},
    async detail(key, limit) { assert.equal(limit, 50); return { isSimulated: true, found: key === "demo", item: null }; }
  });
  for (const [key, code] of [["demo", 200], ["missing", 404]]) {
    const res = response();
    await handlers.detail({ query: {}, params: { key } }, res, assert.fail);
    assert.equal(res.code, code);
  }
});

test("read errors pass to the caller", async () => {
  const error = new Error("database unavailable");
  const handlers = createCoordinatorReadHandlers({ async list() { throw error; }, async detail() { throw error; } });
  let received;
  await handlers.list({ query: {} }, response(), e => { received = e; });
  assert.equal(received, error);
  received = null;
  await handlers.detail({ query: {}, params: { key: "demo" } }, response(), e => { received = e; });
  assert.equal(received, error);
});
