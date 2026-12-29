import test from "node:test";
import assert from "node:assert/strict";
import { listInbox } from "../src/notifications/inbox.js";

test("inbox returns sent in-app notifications for the recipient", async () => {
  const rows = [{ id: "attempt", request_id: "request", read_at: null }];
  const pool = { async query(sql, params) {
    assert.match(sql, /recipient_person_id = \$1/);
    assert.match(sql, /status = 'sent'/);
    assert.match(sql, /channel = 'in_app'/);
    assert.deepEqual(params, ["person", 25]);
    return { rows };
  } };
  assert.deepEqual(await listInbox(pool, "person"), rows);
});

test("inbox validates inputs before querying", async () => {
  const pool = { async query() { throw new Error("UNEXPECTED_QUERY"); } };
  await assert.rejects(listInbox(pool, ""), /INVALID_PERSON/);
  await assert.rejects(listInbox(pool, "person", 101), /INVALID_LIMIT/);
});
