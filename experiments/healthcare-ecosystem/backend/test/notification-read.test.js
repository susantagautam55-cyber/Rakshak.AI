import test from "node:test";
import assert from "node:assert/strict";
import { markNotificationRead } from "../src/notifications/mark-read.js";

function poolWith(responses) {
  const calls = [];
  const client = {
    async query(sql, params) {
      calls.push({ sql, params });
      if (sql === "BEGIN" || sql === "COMMIT" || sql === "ROLLBACK") return { rows: [] };
      assert.ok(responses.length, "unexpected query");
      return { rows: responses.shift() };
    },
    release() { calls.push({ sql: "RELEASE" }); }
  };
  return { calls, async connect() { return client; } };
}

test("a sent notification can be marked read inside recipient context", async () => {
  const pool = poolWith([
    [], [{ id: "attempt", status: "sent" }], [{ read_at: "time" }], []
  ]);
  assert.deepEqual(await markNotificationRead(pool, "attempt", "person"), {
    created: true, readAt: "time"
  });
  assert.deepEqual(pool.calls[1].params, ["person"]);
  assert.deepEqual(pool.calls[3].params, ["attempt", "person"]);
  assert.match(pool.calls[4].sql, /INSERT INTO audit_outbox.event/);
  assert.equal(pool.calls.at(-2).sql, "COMMIT");
});

test("repeated reads preserve the first timestamp", async () => {
  const pool = poolWith([
    [], [{ id: "attempt", status: "sent" }], [], [{ read_at: "first" }]
  ]);
  assert.deepEqual(await markNotificationRead(pool, "attempt", "person"), {
    created: false, readAt: "first"
  });
});

test("missing or unsent notifications are not marked read", async () => {
  for (const [rows, error] of [[[], "NOTIFICATION_NOT_FOUND"], [[{ status: "planned" }], "NOTIFICATION_NOT_SENT"]]) {
    const pool = poolWith([[], rows]);
    await assert.rejects(markNotificationRead(pool, "attempt", "person"), new RegExp(error));
    assert.equal(pool.calls.at(-2).sql, "ROLLBACK");
  }
});

test("read input must be present", async () => {
  await assert.rejects(markNotificationRead(poolWith([]), "", "person"), /INVALID_READ_INPUT/);
});
