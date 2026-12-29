import test from "node:test";
import assert from "node:assert/strict";
import { listPatientRequests } from "../src/blood/list-patient-requests.js";

function poolWith(rows) {
  const calls = [];
  return { calls, async query(sql, params) { calls.push({ sql, params }); return { rows }; } };
}

test("patient history is scoped and paginated", async () => {
  const rows = [
    { id: "a", cursor_created_at: "2026-01-02 00:00:00.123456+00" },
    { id: "b", cursor_created_at: "2026-01-01 00:00:00.000001+00" }
  ];
  const pool = poolWith(rows);
  const result = await listPatientRequests(pool, "person", 1);
  assert.deepEqual(result.requests, [rows[0]]);
  assert.deepEqual(result.next, { createdAt: rows[0].cursor_created_at, id: "a" });
  assert.match(pool.calls[0].sql, /patient_person_id = \$1/);
  assert.deepEqual(pool.calls[0].params, ["person", null, null, 2]);
});

test("empty history and final page have no cursor", async () => {
  const pool = poolWith([]);
  assert.deepEqual(await listPatientRequests(pool, "person"), { requests: [], next: null });
});

test("cursor is passed without losing timestamp precision", async () => {
  const pool = poolWith([]);
  const cursor = { createdAt: "2026-01-01 00:00:00.123456+00", id: "request" };
  await listPatientRequests(pool, "person", 10, cursor);
  assert.deepEqual(pool.calls[0].params, ["person", cursor.createdAt, cursor.id, 11]);
});

test("invalid inputs do not query the database", async () => {
  const pool = poolWith([]);
  await assert.rejects(listPatientRequests(pool, ""), /INVALID_PERSON/);
  await assert.rejects(listPatientRequests(pool, "person", 0), /INVALID_LIMIT/);
  await assert.rejects(listPatientRequests(pool, "person", 1, {}), /INVALID_CURSOR/);
  assert.equal(pool.calls.length, 0);
});
