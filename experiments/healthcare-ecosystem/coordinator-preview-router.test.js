"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createCoordinatorPreviewRouter } = require("./coordinator-preview-router");

test("registers read-only preview routes", () => {
  const routes = [];
  const router = { get(path, handler) { routes.push({ path, handler }); } };
  assert.equal(createCoordinatorPreviewRouter(router, { async query() {} }), router);
  assert.deepEqual(routes.map(route => route.path), ["/notifications", "/notifications/:key"]);
  assert.ok(routes.every(route => typeof route.handler === "function"));
});

test("rejects missing dependencies before registering routes", () => {
  assert.throws(() => createCoordinatorPreviewRouter(null, null), TypeError);
  let registered = false;
  assert.throws(() => createCoordinatorPreviewRouter({ get() { registered = true; } }, null), TypeError);
  assert.equal(registered, false);
});

test("queue route delegates to the synthetic read model", async () => {
  const routes = new Map();
  const calls = [];
  const router = { get(path, handler) { routes.set(path, handler); } };
  createCoordinatorPreviewRouter(router, { async query(sql, args) {
    calls.push({ sql, args });
    return { rows: [], rowCount: 0 };
  } });
  let body;
  await routes.get("/notifications")({ query: { limit: "2", state: "queued" } }, {
    json(value) { body = value; }
  }, assert.fail);
  assert.deepEqual(body, { isSimulated: true, items: [], nextCursor: null });
  assert.deepEqual(calls[0].args, [null, "queued", 3]);
  assert.match(calls[0].sql, /is_simulated = true/);
});

test("detail route reports missing synthetic notification", async () => {
  const routes = new Map();
  createCoordinatorPreviewRouter({ get(path, handler) { routes.set(path, handler); } },
    { async query() { return { rows: [], rowCount: 0 }; } });
  let code, body;
  const res = { status(value) { code = value; return this; }, json(value) { body = value; } };
  await routes.get("/notifications/:key")({ query: {}, params: { key: "demo" } }, res, assert.fail);
  assert.equal(code, 404);
  assert.deepEqual(body, { isSimulated: true, found: false, item: null });
});
