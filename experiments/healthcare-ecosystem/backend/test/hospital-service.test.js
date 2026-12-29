import test from "node:test";
import assert from "node:assert/strict";
import { createHospitalBloodService } from "../src/blood/hospital-service.js";
import { listFacilityRequests } from "../src/blood/list-facility-requests.js";
import { getFacilityRequest } from "../src/blood/facility-request.js";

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

function directoryPool() {
  const calls = [];
  return {
    calls,
    async query(sql, params) {
      calls.push({ sql, params });
      if (sql.includes("FROM directory.facility")) {
        return { rows: [{ id: "facility-1", name: "Sample District Hospital" }] };
      }
      if (sql.includes("FROM platform.organisation")) {
        return { rows: [{ id: "service-1", name: "Sample Blood Service" }] };
      }
      throw new Error("UNEXPECTED_DIRECTORY_QUERY");
    }
  };
}

test("hospital request list is facility-scoped and contains only blood-owned fields", async () => {
  const rows = [
    {
      id: "request-1",
      hospital_facility_id: "facility-1",
      receiving_organisation_id: "service-1",
      status: "submitted",
      version: 1,
      cursor_created_at: "2026-01-01 09:00:00.000123+00"
    },
    {
      id: "request-2",
      hospital_facility_id: "facility-1",
      receiving_organisation_id: "service-1",
      status: "coordinating",
      version: 3,
      cursor_created_at: "2026-01-01 08:00:00.000123+00"
    }
  ];
  const pool = poolWith([rows]);
  const result = await listFacilityRequests(pool, "facility-1", 1);

  assert.deepEqual(result.requests, [rows[0]]);
  assert.deepEqual(result.next, {
    createdAt: rows[0].cursor_created_at,
    id: "request-1"
  });
  assert.deepEqual(pool.calls[0].params, ["facility-1", null, null, 2]);
  assert.match(pool.calls[0].sql, /hospital_facility_id = \$1/);
  assert.doesNotMatch(pool.calls[0].sql, /JOIN platform\.organisation|JOIN directory\.facility/);
  assert.doesNotMatch(pool.calls[0].sql, /patient_person_id/);
});

test("hospital request list validates facility, page size and cursor before querying", async () => {
  const pool = poolWith([]);
  await assert.rejects(listFacilityRequests(pool, ""), /INVALID_FACILITY/);
  await assert.rejects(listFacilityRequests(pool, "facility-1", 101), /INVALID_LIMIT/);
  await assert.rejects(listFacilityRequests(pool, "facility-1", 10, {}), /INVALID_CURSOR/);
  assert.equal(pool.calls.length, 0);
});

test("hospital request detail is scoped to the supplied facility", async () => {
  const request = {
    id: "request-3",
    hospital_facility_id: "facility-2",
    receiving_organisation_id: "service-2",
    status: "ready_for_collection",
    version: 4
  };
  const pool = poolWith([[request]]);
  assert.deepEqual(await getFacilityRequest(pool, "request-3", "facility-2"), request);
  assert.match(pool.calls[0].sql, /hospital_facility_id = \$2/);
  assert.deepEqual(pool.calls[0].params, ["request-3", "facility-2"]);
  assert.equal(Object.hasOwn(request, "patient_person_id"), false);
});

test("hospital service returns lifecycle history and hydrates directory names separately", async () => {
  const request = {
    id: "request-4",
    hospital_facility_id: "facility-1",
    receiving_organisation_id: "service-1",
    status: "coordinating",
    version: 3
  };
  const history = [
    { sequence: 1, previous_status: null, next_status: "submitted" },
    { sequence: 2, previous_status: "submitted", next_status: "acknowledged" },
    { sequence: 3, previous_status: "acknowledged", next_status: "coordinating" }
  ];
  const bloodPool = poolWith([[request], history]);
  const organisationPool = directoryPool();
  const service = createHospitalBloodService({ bloodPool, organisationPool });
  const result = await service.detail("facility-1", "request-4");

  assert.deepEqual(result, {
    request: {
      ...request,
      hospital_facility_name: "Sample District Hospital",
      receiving_organisation_name: "Sample Blood Service"
    },
    history
  });
  assert.equal(bloodPool.calls.length, 2);
  assert.equal(organisationPool.calls.length, 2);
  assert.doesNotMatch(bloodPool.calls[0].sql, /patient_person_id|JOIN/);
});

test("hospital service does not read history for a request belonging to another facility", async () => {
  const bloodPool = poolWith([[]]);
  const organisationPool = directoryPool();
  const service = createHospitalBloodService({ bloodPool, organisationPool });
  assert.equal(await service.detail("facility-2", "request-5"), null);
  assert.equal(bloodPool.calls.length, 1);
  assert.equal(organisationPool.calls.length, 0);
});

test("hospital service rejects a missing facility context before querying", async () => {
  const bloodPool = poolWith([]);
  const organisationPool = directoryPool();
  const service = createHospitalBloodService({ bloodPool, organisationPool });
  await assert.rejects(service.list(" "), /INVALID_FACILITY/);
  await assert.rejects(service.detail("", "request-6"), /INVALID_FACILITY/);
  assert.equal(bloodPool.calls.length, 0);
  assert.equal(organisationPool.calls.length, 0);
});
