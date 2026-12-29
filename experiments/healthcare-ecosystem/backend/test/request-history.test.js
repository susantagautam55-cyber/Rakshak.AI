import test from "node:test";
import assert from "node:assert/strict";
import { requestHistory } from "../src/blood/request-history.js";

test("history returns ordered transition summaries", async () => {
  const rows = [
    { sequence: 1, previous_status: null, next_status: "submitted" },
    { sequence: 2, previous_status: "submitted", next_status: "acknowledged" }
  ];
  const pool = { async query(sql, params) {
    assert.match(sql, /ORDER BY sequence ASC/);
    assert.deepEqual(params, ["request"]);
    return { rows };
  } };
  assert.deepEqual(await requestHistory(pool, "request"), rows);
});

test("empty history and missing request input", async () => {
  const pool = { async query() { return { rows: [] }; } };
  assert.deepEqual(await requestHistory(pool, "request"), []);
  await assert.rejects(requestHistory(pool, ""), /INVALID_REQUEST/);
});
