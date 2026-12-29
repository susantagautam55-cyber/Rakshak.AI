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
      if (["BEGIN", "COMMIT", "ROLLBACK"].includes(statement) ||
          statement.startsWith("SELECT set_config(")) return { rows: [] };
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

test("coordinator queue is scoped to its organisation and hydrates facility names separately", async () => {
  const request = {
    id: "request-001",
    hospital_facility_id: "facility-001",
    receiving_organisation_id: "blood-service-001",
    status: "submitted",
    version: 1,
    created_at: "2026-01-01T09:00:00.000Z",
    cursor_created_at: "2026-01-01 09:00:00+00"
  };
  const bloodPool = poolWith([[request]]);
  const organisationPool = poolWith([[
    { id: "facility-001", name: "Sample District Hospital" }
  ]]);
  const service = createBloodCoordinatorService({ bloodPool, organisationPool });
  const result = await service.list("blood-service-001");

  assert.deepEqual(result.requests, [{
    ...request,
    hospital_facility_name: "Sample District Hospital"
  }]);
  assert.equal(result.next, null);
  assert.deepEqual(bloodPool.calls[0].params, ["blood-service-001", null, null, 26]);
  assert.match(bloodPool.calls[0].sql, /receiving_organisation_id = \$1/);
  assert.doesNotMatch(bloodPool.calls[0].sql, /JOIN directory\.facility|JOIN platform\.organisation/);
  assert.doesNotMatch(bloodPool.calls[0].sql, /patient_person_id/);
  assert.match(organisationPool.calls[0].sql, /FROM directory\.facility/);
});

test("coordinator detail loads blood history and hydrates the facility through the organisation pool", async () => {
  const request = {
    id: "request-002",
    hospital_facility_id: "facility-002",
    receiving_organisation_id: "blood-service-001",
    status: "coordinating",
    version: 3
  };
  const history = [
    { sequence: 1, previous_status: null, next_status: "submitted" },
    { sequence: 2, previous_status: "submitted", next_status: "acknowledged" },
    { sequence: 3, previous_status: "acknowledged", next_status: "coordinating" }
  ];
  const bloodPool = poolWith([[request], history]);
  const organisationPool = poolWith([[
    { id: "facility-002", name: "Sample Community Hospital" }
  ]]);
  const service = createBloodCoordinatorService({ bloodPool, organisationPool });
  const result = await service.detail("blood-service-001", "request-002");

  assert.deepEqual(result, {
    request: { ...request, hospital_facility_name: "Sample Community Hospital" },
    history
  });
  assert.equal(Object.hasOwn(result.request, "patient_person_id"), false);
  assert.match(bloodPool.calls[0].sql, /receiving_organisation_id = \$2/);
  assert.match(bloodPool.calls[1].sql, /FROM blood\.transition/);
  assert.deepEqual(bloodPool.calls.map(call => call.params), [
    ["request-002", "blood-service-001"],
    ["request-002"]
  ]);
});

test("coordinator detail does not read history for a request outside its queue", async () => {
  const bloodPool = poolWith([[]]);
  const organisationPool = poolWith([]);
  const service = createBloodCoordinatorService({ bloodPool, organisationPool });
  assert.equal(await service.detail("another-blood-service", "request-003"), null);
  assert.equal(bloodPool.calls.length, 1);
  assert.equal(organisationPool.calls.length, 0);
});

test("coordinator service rejects a missing organisation before querying", async () => {
  const bloodPool = poolWith([]);
  const organisationPool = poolWith([]);
  const service = createBloodCoordinatorService({ bloodPool, organisationPool });
  await assert.rejects(service.list(" "), /INVALID_ORGANISATION/);
  await assert.rejects(service.detail("", "request-004"), /INVALID_ORGANISATION/);
  assert.equal(bloodPool.calls.length, 0);
  assert.equal(organisationPool.calls.length, 0);
});

test("coordinator service records a workflow transition for its organisation", async () => {
  const current = {
    id: "request-005",
    receiving_organisation_id: "blood-service-001",
    status: "acknowledged",
    version: 2
  };
  const updated = { ...current, status: "coordinating", version: 3 };
  const bloodPool = transactionPoolWith([[current], [updated], [], [], []]);
  const organisationPool = poolWith([]);
  const service = createBloodCoordinatorService({ bloodPool, organisationPool });
  const result = await service.transition(
    "blood-service-001",
    "request-005",
    { personId: "staff-001", membershipId: "membership-001" },
    { nextStatus: "coordinating", expectedVersion: 2 }
  );

  assert.deepEqual(result, updated);
  const lockedRequest = bloodPool.calls.find(call => call.statement?.includes("FROM blood.request"));
  assert.match(lockedRequest.statement, /receiving_organisation_id = \$2/);
  assert.match(lockedRequest.statement, /FOR UPDATE/);
  assert.match(bloodPool.calls.find(call =>
    call.statement?.includes("INSERT INTO audit_outbox.event")
  ).statement, /INSERT INTO audit_outbox.event/);
  assert.equal(bloodPool.calls.at(-2).statement, "COMMIT");
  assert.equal(bloodPool.calls.at(-1).statement, "RELEASE");
});
