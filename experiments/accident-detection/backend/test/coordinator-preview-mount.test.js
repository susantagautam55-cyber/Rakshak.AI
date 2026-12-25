"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const app = require("../server");

test("opt-in coordinator preview serves synthetic queue and missing detail", async () => {
  const queries = [];
  app.locals.mountSyntheticCoordinatorPreview({
    async query(sql, args) {
      queries.push({ sql, args });
      return { rows: [], rowCount: 0 };
    }
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  const base = "http://127.0.0.1:" + server.address().port + "/preview/coordinator/notifications";
  try {
    const list = await fetch(base + "?limit=2&state=queued");
    assert.equal(list.status, 200);
    assert.deepEqual(await list.json(), { isSimulated: true, items: [], nextCursor: null });
    const detail = await fetch(base + "/demo");
    assert.equal(detail.status, 404);
    assert.deepEqual(await detail.json(), { isSimulated: true, found: false, item: null });
    const invalid = await fetch(base + "?limit=101");
    assert.equal(invalid.status, 400);
    assert.ok(queries.length >= 2);
    assert.ok(queries.every(q => q.sql.includes("is_simulated")));
  } finally {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
