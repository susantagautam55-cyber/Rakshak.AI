import test from "node:test";
import assert from "node:assert/strict";
import { createBloodCoordinatorService } from "../src/blood/coordinator-service.js";

function poolWith(responses) {
  const calls = [];
  return {
    calls,
    async query(sql, params) {
      calls.push({ sql, params });
      if (!responses.length) throw new Error("UNEXPECTED_QUERY");
      return { rows: responses.shift() };
    }
  };
}

function transactionPoolWith(responses) {
  const calls = [];
  const client = {
    async query(sql, params) {
      const statement = sql.trim();
      calls.push({ statement, params });
      if (["BEGIN", "COMMIT", "ROLLBACK"].includes(statement) || statement.startsWith("SELECT set_config(")) return { rows: [] };
      if (!responses.length) throw new Error("UNEXPECTED_QUERY");
      return { rows: responses.shift() };
    },
    release() { calls.push({ statement: "RELEASE" }); }
  };
  return {
    calls,
    async query() { throw new Error("UNEXPECTED_POOL_QUERY"); },
    async connect() { return client; }
  };
}

test("coordinator queue is scoped to the receiving organisation and includes facility names", async () => {
  const rows = [{
    id: "request-001",
    hospital_facility_id: "facility-001",
    hospital_facility_name: "Sample District Hospital",
    receiving_organisation_id: "blood-service-001",
    status: "submitted",
    version: 1,
    created_at: "2026-01-01T09:00:00.000Z",
    cursor_created_at: "2026-01-01 09:00:00+00"
  }];
  const pool = poolWith([rows]);
  const service = createBloodCoordinatorService(pool);
  const result = await service.list("blood-service-001");

  assert.deepEqual(result.requests, rows);
  assert.equal(result.next, null);
  assert.deepEqual(pool.calls[0].params, ["blood-service-001", null, null, 26]);
  assert.match(pool.calls[0].sql, /receiving_organisation_id = \$1/);
  assert.match(pool.calls[0].sql, /JOIN directory\.facility/);
  assert.match(pool.calls[0].sql, /hospital_facility_name/);
  assert.doesNotMatch(pool.calls[0].sql, /patient_person_id/);
});

test("coordinator detail returns transition history without patient identity fields", async () => {
  const request = {
    id: "request-002",
    hospital_facility_id: "facility-002",
    hospital_facility_name: "Sample Community Hospital",
    receiving_organisation_id: "blood-service-001",
    status: "coordinating",
    version: 3
  };
  const history = [
    { sequence: 1, previous_status: null, next_status: "submitted" },
    { sequence: 2, previous_status: "submitted", next_status: "acknowledged" },
    { sequence: 3, previous_status: "acknowledged", next_status: "coordinating" }
  ];
  const pool = poolWith([[request], history]);
  const service = createBloodCoordinatorService(pool);
  const result = await service.detail("blood-service-001", "request-002");

  assert.deepEqual(result, { request, history });
  assert.equal(Object.hasOwn(result.request, "patient_person_id"), false);
  assert.match(pool.calls[0].sql, /receiving_organisation_id = \$2/);
  assert.match(pool.calls[1].sql, /FROM blood\.transition/);
  assert.deepEqual(pool.calls.map(call => call.params), [
    ["request-002", "blood-service-001"],
    ["request-002"]
  ]);
});

test("coordinator detail does not read history for a request outside its queue", async () => {
  const pool = poolWith([[]]);
  const service = createBloodCoordinatorService(pool);

  assert.equal(await service.detail("another-blood-service", "request-003"), null);
  assert.equal(pool.calls.length, 1);
});

test("coordinator service rejects a missing organisation before querying", async () => {
  const pool = poolWith([]);
  const service = createBloodCoordinatorService(pool);

  await assert.rejects(service.list(" "), /INVALID_ORGANISATION/);
  await assert.rejects(service.detail("", "request-004"), /INVALID_ORGANISATION/);
  assert.equal(pool.calls.length, 0);
});
test("coordinator service records a workflow transition for its organisation", async () => {
  const current = {
    id: "request-005",
    receiving_organisation_id: "blood-service-001",
    status: "acknowledged",
    version: 2
  };
  const updated = { ...current, status: "coordinating", version: 3 };
  const pool = transactionPoolWith([[current], [updated], [], []]);
  const service = createBloodCoordinatorService(pool);
  const result = await service.transition(
    "blood-service-001",
    "request-005",
    { personId: "staff-001", membershipId: "membership-001" },
    { nextStatus: "coordinating", expectedVersion: 2 }
  );

  assert.deepEqual(result, updated);
  const lockedRequest = pool.calls.find(call => call.statement.includes("FROM blood.request"));
  assert.match(lockedRequest.statement, /receiving_organisation_id = \$2/);
  assert.match(lockedRequest.statement, /FOR UPDATE/);
  assert.equal(pool.calls.at(-2).statement, "COMMIT");
  assert.equal(pool.calls.at(-1).statement, "RELEASE");
});
