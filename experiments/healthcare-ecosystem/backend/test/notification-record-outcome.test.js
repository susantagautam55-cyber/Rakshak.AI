import test from "node:test";
import assert from "node:assert/strict";
import { recordNotificationOutcome } from "../src/notifications/record-outcome.js";

function poolFor(status) {
  const calls = [];
  const client = {
    async query(sql, params) {
      calls.push(sql.trim());
      if (sql.includes("SELECT id, status")) return { rows: status ? [{ id: "a", status }] : [] };
      if (sql.includes("UPDATE")) return { rows: [{ id: "a", status: params[1] }] };
      return { rows: [] };
    },
    release() { calls.push("RELEASE"); }
  };
  return { calls, async connect() { return client; } };
}

test("records a planned attempt outcome", async () => {
  const pool = poolFor("planned");
  assert.deepEqual(await recordNotificationOutcome(pool, "a", "sent"), {
    attempt: { id: "a", status: "sent" }, changed: true
  });
  assert.deepEqual(pool.calls.slice(-2), ["COMMIT", "RELEASE"]);
  assert.doesNotMatch(pool.calls[1], /FOR UPDATE/);
  assert.match(pool.calls[2], /status = 'planned'/);
  assert.match(pool.calls[3], /INSERT INTO audit_outbox.event/);
});

test("repeated outcome does not update the attempt", async () => {
  const pool = poolFor("failed");
  assert.equal((await recordNotificationOutcome(pool, "a", "failed")).changed, false);
  assert.equal(pool.calls.some(sql => sql.startsWith("UPDATE ")), false);
});

test("a concurrent identical outcome is treated as idempotent", async () => {
  const calls = [];
  let status = "planned";
  const client = {
    async query(sql, params) {
      calls.push(sql.trim());
      if (sql.startsWith("SELECT id, status")) return { rows: [{ id: "a", status }] };
      if (sql.startsWith("UPDATE ")) {
        status = params[1];
        return { rows: [] };
      }
      return { rows: [] };
    },
    release() { calls.push("RELEASE"); }
  };
  const pool = { calls, async connect() { return client; } };
  const result = await recordNotificationOutcome(pool, "a", "sent");
  assert.deepEqual(result, {
    attempt: { id: "a", status: "sent" },
    changed: false
  });
  assert.equal(calls.filter(sql => sql.startsWith("SELECT id, status")).length, 2);
});

test("conflicting outcome rolls back", async () => {
  const pool = poolFor("sent");
  await assert.rejects(recordNotificationOutcome(pool, "a", "failed"), /INVALID_NOTIFICATION_STATE/);
  assert.deepEqual(pool.calls.slice(-2), ["ROLLBACK", "RELEASE"]);
});

test("missing attempt rolls back", async () => {
  const pool = poolFor(null);
  await assert.rejects(recordNotificationOutcome(pool, "a", "sent"), /ATTEMPT_NOT_FOUND/);
  assert.deepEqual(pool.calls.slice(-2), ["ROLLBACK", "RELEASE"]);
});

test("invalid outcome is rejected before opening a transaction", async () => {
  const pool = poolFor("planned");
  await assert.rejects(recordNotificationOutcome(pool, "a", "acknowledged"), /INVALID_NOTIFICATION_OUTCOME/);
  assert.deepEqual(pool.calls, []);
});
