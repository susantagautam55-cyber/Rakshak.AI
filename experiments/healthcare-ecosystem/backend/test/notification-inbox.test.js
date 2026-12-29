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
      return { rows };
    },
    release() { calls.push({ sql: "RELEASE" }); }
  };
  return { calls, async connect() { return client; } };
}

test("inbox returns only sent in-app notifications under recipient context", async () => {
  const rows = [{ id: "attempt", request_id: "request", read_at: null }];
  const pool = poolWith(rows);
  assert.deepEqual(await listInbox(pool, "person"), rows);
  assert.deepEqual(pool.calls[1].params, ["rakshak.person_id", "person"]);
  assert.match(pool.calls[2].sql, /INSERT INTO audit_outbox.event/);
  assert.match(pool.calls[2].sql, /recipient_person_id = \$1/);
  assert.match(pool.calls[2].sql, /status = 'sent'/);
  assert.match(pool.calls[2].sql, /channel = 'in_app'/);
  assert.deepEqual(pool.calls[2].params.slice(0, 2), ["person", 25]);
  assert.match(pool.calls[2].params[2], /^[0-9a-f-]{36}$/i);
  assert.equal(pool.calls.at(-2).sql, "COMMIT");
});

test("inbox validates inputs before opening a connection", async () => {
  const pool = { async connect() { throw new Error("UNEXPECTED_CONNECTION"); } };
  await assert.rejects(listInbox(pool, ""), /INVALID_PERSON/);
  await assert.rejects(listInbox(pool, "person", 101), /INVALID_LIMIT/);
});
