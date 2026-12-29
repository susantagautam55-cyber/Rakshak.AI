import test from "node:test";
import assert from "node:assert/strict";
import { listFacilities, listBloodServices } from "../src/directory/participating.js";

test("facility directory returns the query results", async () => {
  const rows = [{ id: "facility", name: "Fictional hospital", organisation_id: "org" }];
  const pool = { async query(sql) {
    assert.match(sql, /facility\.status = 'active'/);
    assert.match(sql, /organisation\.status = 'active'/);
    return { rows };
  } };
  assert.deepEqual(await listFacilities(pool), rows);
});

test("blood service directory returns active blood services", async () => {
  const pool = { async query(sql) {
    assert.match(sql, /type = 'blood_service'/);
    assert.match(sql, /status = 'active'/);
    return { rows: [] };
  } };
  assert.deepEqual(await listBloodServices(pool), []);
});
