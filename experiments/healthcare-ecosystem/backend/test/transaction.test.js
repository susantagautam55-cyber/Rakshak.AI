import test from "node:test";
import assert from "node:assert/strict";
import { transaction } from "../src/storage/transaction.js";
import { publishPending } from "../src/events/publisher.js";

function fakePool(rows = []) {
  const calls = [];
  const client = {
    async query(sql) {
      calls.push(sql.trim());
      return { rows };
    },
    release() { calls.push("RELEASE"); }
  };
  return { calls, async connect() { return client; } };
}

test("transaction commits successful work", async () => {
  const pool = fakePool();
  assert.equal(await transaction(pool, async () => 42), 42);
  assert.deepEqual(pool.calls, ["BEGIN", "COMMIT", "RELEASE"]);
});

test("transaction rolls back failed work", async () => {
  const pool = fakePool();
  await assert.rejects(transaction(pool, async () => { throw new Error("failure"); }), /failure/);
  assert.deepEqual(pool.calls, ["BEGIN", "ROLLBACK", "RELEASE"]);
});

test("failed publication leaves the batch uncommitted", async () => {
  const pool = fakePool([{
    id: "event-001", event_type: "healthcare.blood.request.submitted",
    schema_version: 1, aggregate_id: "request-001", aggregate_version: 1,
    created_at: "2026-01-01T00:00:00Z", payload: {}
  }]);
  await assert.rejects(publishPending(pool, async () => { throw new Error("offline"); }), /offline/);
  assert.equal(pool.calls.at(-2), "ROLLBACK");
  assert.equal(pool.calls.at(-1), "RELEASE");
  assert.equal(pool.calls.includes("COMMIT"), false);
});

test("publication limit is bounded", async () => {
  await assert.rejects(publishPending(fakePool(), async () => {}, 0), /INVALID_LIMIT/);
});
