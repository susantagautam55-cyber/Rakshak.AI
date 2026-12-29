import test from "node:test";
import assert from "node:assert/strict";
import { listInbox } from "../src/notifications/inbox.js";

function poolWith(rows) {
  const calls = [];
  const client = {
    async query(sql, params) {
      calls.push({ sql, params });
      if (["BEGIN", "COMMIT", "ROLLBACK"].includes(sql)) return { rows: [] };
      if (sql.includes("set_config")) return { rows: [] };
      if (sql.includes("INSERT INTO audit_outbox.event")) return { rows: [] };
      return { rows };
    },
    release() { calls.push({ sql: "RELEASE" }); }
  };
  return { calls, async connect() { return client; } };
}

test("inbox query and view audit share a transaction and recipient context", async () => {
  const rows = [{ id: "attempt", request_id: "request", read_at: null }];
  const pool = poolWith(rows);
  assert.deepEqual(await listInbox(pool, "person"), rows);
  assert.equal(pool.calls[0].sql, "BEGIN");
  assert.match(pool.calls[1].sql, /set_config\('rakshak.person_id'/);
  assert.deepEqual(pool.calls[1].params, ["person"]);
  assert.match(pool.calls[2].sql, /INSERT INTO audit_outbox.event/);
  assert.equal(pool.calls[2].params[1], "notification.inbox.viewed");
  assert.equal(pool.calls[2].params[3], "person");
  assert.equal(pool.calls[2].params[5], "notification_inbox");
  assert.match(pool.calls[3].sql, /recipient_person_id = \$1/);
  assert.match(pool.calls[3].sql, /status = 'sent'/);
  assert.match(pool.calls[3].sql, /channel = 'in_app'/);
  assert.deepEqual(pool.calls[3].params, ["person", 25]);
  assert.equal(pool.calls.at(-2).sql, "COMMIT");
  assert.equal(pool.calls.at(-1).sql, "RELEASE");
});

test("an empty inbox is still audited", async () => {
  const pool = poolWith([]);
  assert.deepEqual(await listInbox(pool, "person"), []);
  assert.equal(
    pool.calls.filter(call => call.sql.includes("INSERT INTO audit_outbox.event")).length,
    1
  );
  assert.equal(pool.calls.at(-2).sql, "COMMIT");
});

test("inbox validates inputs before opening a connection", async () => {
  const pool = { async connect() { throw new Error("UNEXPECTED_CONNECTION"); } };
  await assert.rejects(listInbox(pool, ""), /INVALID_PERSON/);
  await assert.rejects(listInbox(pool, "person", 101), /INVALID_LIMIT/);
});
