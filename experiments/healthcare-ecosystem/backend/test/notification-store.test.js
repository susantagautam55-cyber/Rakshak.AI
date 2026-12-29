import test from "node:test";
import assert from "node:assert/strict";
import { storeNotificationPlan } from "../src/notifications/store.js";

const event = {
  eventId: "event-1",
  eventType: "healthcare.blood.request.submitted",
  schemaVersion: 1,
  aggregateId: "request-1",
  payload: { requestId: "request-1" }
};

function poolFor(insert) {
  const calls = [];
  const client = {
    async query(sql, params) {
      calls.push(sql.trim());
      if (sql.includes("INSERT INTO")) return insert(params);
      return { rows: [] };
    },
    release() { calls.push("RELEASE"); }
  };
  return { calls, async connect() { return client; } };
}

test("stores a planned notification in a transaction", async () => {
  const pool = poolFor(params => {
    assert.deepEqual(params.slice(1), ["request-1", "staff-1", "event-1", "in_app", "review_request"]);
    return { rows: [{ id: "attempt-1" }] };
  });
  const result = await storeNotificationPlan(pool, event, "staff-1");
  assert.equal(result.created, true);
  assert.equal(result.id, "attempt-1");
  assert.equal(pool.calls[0], "BEGIN");
  assert.deepEqual(pool.calls.slice(-2), ["COMMIT", "RELEASE"]);
});

test("duplicate plans are reported without creating another row", async () => {
  const pool = poolFor(() => ({ rows: [] }));
  assert.equal((await storeNotificationPlan(pool, event, "staff-1")).created, false);
});

test("failed inserts roll back and release the connection", async () => {
  const pool = poolFor(() => { throw new Error("database failure"); });
  await assert.rejects(storeNotificationPlan(pool, event, "staff-1"), /database failure/);
  assert.deepEqual(pool.calls.slice(-2), ["ROLLBACK", "RELEASE"]);
});

test("invalid plans do not open a transaction", async () => {
  const pool = poolFor(() => ({ rows: [] }));
  await assert.rejects(storeNotificationPlan(pool, event, ""), /INVALID_RECIPIENT/);
  assert.deepEqual(pool.calls, []);
});
