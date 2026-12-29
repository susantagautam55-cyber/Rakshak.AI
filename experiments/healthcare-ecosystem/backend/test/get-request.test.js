import test from "node:test";
import assert from "node:assert/strict";
import { getPatientRequest, getOrganisationRequest } from "../src/blood/get-request.js";

function poolWith(rows) {
  const calls = [];
  return { calls, async query(sql, params) { calls.push({ sql, params }); return { rows }; } };
}

test("patient detail is limited to the supplied patient", async () => {
  const request = { id: "request", status: "submitted" };
  const pool = poolWith([request]);
  assert.deepEqual(await getPatientRequest(pool, "request", "person"), request);
  assert.match(pool.calls[0].sql, /patient_person_id = \$2/);
  assert.deepEqual(pool.calls[0].params, ["request", "person"]);
});

test("organisation detail is limited to the receiving organisation", async () => {
  const pool = poolWith([]);
  assert.equal(await getOrganisationRequest(pool, "request", "org"), null);
  assert.match(pool.calls[0].sql, /receiving_organisation_id = \$2/);
  assert.deepEqual(pool.calls[0].params, ["request", "org"]);
});

test("missing identifiers are rejected before querying", async () => {
  const pool = poolWith([]);
  await assert.rejects(getPatientRequest(pool, "", "person"), /INVALID_REQUEST/);
  await assert.rejects(getOrganisationRequest(pool, "request", ""), /INVALID_REQUEST/);
  assert.equal(pool.calls.length, 0);
});
