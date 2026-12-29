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

function poolFor({
  insertRows = [{ id: "attempt-1" }],
  insertError = null,
  auditError = null
} = {}) {
  const calls = [];
  const client = {
    async query(sql, params) {
      const statement = sql.trim();
      calls.push({ statement, params });
      if (statement.includes("INSERT INTO notification.attempt")) {
        if (insertError) throw insertError;
        return { rows: insertRows };
      }
      if (statement.includes("INSERT INTO audit_outbox.event")) {
        if (auditError) throw auditError;
        return { rows: [] };
      }
      return { rows: [] };
    },
    release() { calls.push({ statement: "RELEASE" }); }
  };
  return { calls, async connect() { return client; } };
}

test("stores a planned notification and its audit row in one transaction", async () => {
  const pool = poolFor();
  const result = await storeNotificationPlan(pool, event, "staff-1");
  assert.equal(result.created, true);
  assert.equal(result.id, "attempt-1");
  assert.equal(pool.calls[0].statement, "BEGIN");
  const attemptIndex = pool.calls.findIndex(call => call.statement.includes("INSERT INTO notification.attempt"));
  const auditIndex = pool.calls.findIndex(call => call.statement.includes("INSERT INTO audit_outbox.event"));
  assert.ok(attemptIndex > 0);
  assert.ok(auditIndex > attemptIndex);
  assert.equal(pool.calls[auditIndex].params[1], "notification.plan.created");
  assert.deepEqual(pool.calls.slice(-2).map(call => call.statement), ["COMMIT", "RELEASE"]);
});

test("duplicate plans do not create duplicate audit rows", async () => {
  const pool = poolFor({ insertRows: [] });
  assert.equal((await storeNotificationPlan(pool, event, "staff-1")).created, false);
  assert.equal(pool.calls.some(call => call.statement.includes("INSERT INTO audit_outbox.event")), false);
});

test("a failed plan insert rolls back and releases the connection", async () => {
  const pool = poolFor({ insertError: new Error("database failure") });
  await assert.rejects(storeNotificationPlan(pool, event, "staff-1"), /database failure/);
  assert.deepEqual(pool.calls.slice(-2).map(call => call.statement), ["ROLLBACK", "RELEASE"]);
});

test("audit outbox failure rolls the notification plan back", async () => {
  const pool = poolFor({ auditError: new Error("AUDIT_OUTBOX_FAILED") });
  await assert.rejects(storeNotificationPlan(pool, event, "staff-1"), /AUDIT_OUTBOX_FAILED/);
  assert.deepEqual(pool.calls.slice(-2).map(call => call.statement), ["ROLLBACK", "RELEASE"]);
});

test("invalid plans do not open a transaction", async () => {
  const pool = poolFor();
  await assert.rejects(storeNotificationPlan(pool, event, ""), /INVALID_RECIPIENT/);
  assert.deepEqual(pool.calls, []);
});
