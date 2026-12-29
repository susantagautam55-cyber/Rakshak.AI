import test from "node:test";
import assert from "node:assert/strict";
import { listRequests } from "../src/blood/list-requests.js";

function poolWith(rows) {
  const calls = [];
  return {
    calls,
    async query(sql, params) {
      calls.push({ sql, params });
      return { rows };
    }
  };
}

test("queue returns a bounded page and cursor", async () => {
  const rows = [
    { id: "a", created_at: "2026-01-02T00:00:00Z" },
    { id: "b", created_at: "2026-01-01T00:00:00Z", cursor_created_at: "2026-01-01 00:00:00.000123+00" },
    { id: "c", created_at: "2025-12-31T00:00:00Z" }
  ];
  const pool = poolWith(rows);
  const result = await listRequests(pool, "organisation", 2);
  assert.deepEqual(result.requests, rows.slice(0, 2));
  assert.deepEqual(result.next, { createdAt: rows[1].cursor_created_at, id: "b" });
  assert.deepEqual(pool.calls[0].params, ["organisation", null, null, 3]);
});

test("last page and empty queue have no cursor", async () => {
  for (const rows of [[], [{ id: "a", created_at: "2026-01-01T00:00:00Z" }]]) {
    const result = await listRequests(poolWith(rows), "organisation", 2);
    assert.deepEqual(result, { requests: rows, next: null });
  }
});

test("cursor is passed to the next page", async () => {
  const pool = poolWith([]);
  const cursor = { createdAt: "2026-01-01T00:00:00Z", id: "request" };
  await listRequests(pool, "organisation", 10, cursor);
  assert.deepEqual(pool.calls[0].params, ["organisation", cursor.createdAt, cursor.id, 11]);
});

test("invalid queue inputs are rejected", async () => {
  const pool = poolWith([]);
  await assert.rejects(listRequests(pool, ""), /INVALID_ORGANISATION/);
  await assert.rejects(listRequests(pool, "org", 101), /INVALID_LIMIT/);
  await assert.rejects(listRequests(pool, "org", 10, {}), /INVALID_CURSOR/);
  assert.equal(pool.calls.length, 0);
});
