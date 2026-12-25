"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { createCoordinatorReadService } = require("./coordinator-read-service");

test("requires a query pool", () => {
  assert.throws(() => createCoordinatorReadService(null), TypeError);
});

test("delegates queue and detail reads to the supplied pool", async () => {
  const calls = [];
  const pool = { async query(sql, args) {
    calls.push({ sql, args });
    return { rows: [], rowCount: 0 };
  } };
  const service = createCoordinatorReadService(pool);
  assert.deepEqual(await service.list({ limit: 2, state: "queued" }), { isSimulated: true, items: [], nextCursor: null });
  assert.equal(await service.detail("missing", 10), null);
  assert.deepEqual(calls[0].args, [null, "queued", 3]);
  assert.deepEqual(calls[1].args, ["missing", 10]);
  assert.match(calls[0].sql, /is_simulated = true/);
  assert.match(calls[1].sql, /is_simulated = true/);
});

test("invalid options fail before querying", async () => {
  let calls = 0;
  const service = createCoordinatorReadService({ async query() { calls++; } });
  await assert.rejects(service.list({ limit: 0 }), RangeError);
  await assert.rejects(service.detail("", 1), TypeError);
  assert.equal(calls, 0);
});
