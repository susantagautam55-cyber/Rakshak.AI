import test from "node:test";
import assert from "node:assert/strict";
import { submitRequest, recordOrganisationTransition } from "../src/blood/requests.js";

function scriptedPool(responses) {
  const calls = [];
  const client = {
    async query(sql, values) {
      const statement = sql.trim();
      calls.push({ statement, values });
      if (["BEGIN", "COMMIT", "ROLLBACK"].includes(statement)) return { rows: [] };
      if (!responses.length) throw new Error("UNEXPECTED_QUERY");
      const response = responses.shift();
      if (response instanceof Error) throw response;
      return { rows: response };
    },
    release() { calls.push({ statement: "RELEASE" }); }
  };
  return { calls, async connect() { return client; } };
}

const input = {
  submissionKey: "submission-001",
  hospitalFacilityId: "facility-001",
  receivingOrganisationId: "organisation-001"
};
const request = {
  id: "request-001",
  patient_person_id: "person-001",
  hospital_facility_id: input.hospitalFacilityId,
  receiving_organisation_id: input.receivingOrganisationId,
  status: "submitted",
  version: 1
};

test("submission writes history and event before commit", async () => {
  const pool = scriptedPool([[request], [{ facility_id: input.hospitalFacilityId, receiving_organisation_id: input.receivingOrganisationId }], [], []]);
  const result = await submitRequest(pool, "person-001", input);
  assert.equal(result.created, true);
  assert.equal(result.request.id, request.id);
  assert.match(pool.calls[2].statement, /JOIN platform.organisation receiving/);
  assert.match(pool.calls[3].statement, /INSERT INTO blood.transition/);
  assert.match(pool.calls[4].statement, /INSERT INTO outbox.event/);
  assert.equal(pool.calls[5].statement, "COMMIT");
  assert.equal(pool.calls[6].statement, "RELEASE");
});

test("repeated submission returns the existing request", async () => {
  const pool = scriptedPool([[], [request]]);
  const result = await submitRequest(pool, "person-001", input);
  assert.equal(result.created, false);
  assert.equal(result.request.id, request.id);
  assert.equal(pool.calls.some(call => /INSERT INTO outbox.event/.test(call.statement)), false);
});

test("reusing a submission key with different details fails", async () => {
  const pool = scriptedPool([[], [request]]);
  await assert.rejects(submitRequest(pool, "person-001", {
    ...input, hospitalFacilityId: "another-facility"
  }), /SUBMISSION_CONFLICT/);
  assert.equal(pool.calls.at(-2).statement, "ROLLBACK");
});

test("event failure rolls back the submission", async () => {
  const pool = scriptedPool([[request], [{ facility_id: input.hospitalFacilityId, receiving_organisation_id: input.receivingOrganisationId }], [], new Error("EVENT_FAILED")]);
  await assert.rejects(submitRequest(pool, "person-001", input), /EVENT_FAILED/);
  assert.equal(pool.calls.at(-2).statement, "ROLLBACK");
});

test("stale organisation transition does not write history", async () => {
  const pool = scriptedPool([[request]]);
  await assert.rejects(recordOrganisationTransition(
    pool, input.receivingOrganisationId, request.id,
    { personId: "staff-001", membershipId: "membership-001" },
    { nextStatus: "acknowledged", expectedVersion: 2 }
  ), /VERSION_CONFLICT/);
  assert.equal(pool.calls.length, 4);
  assert.equal(pool.calls[2].statement, "ROLLBACK");
});

test("organisation transition records the new version and event", async () => {
  const updated = { ...request, status: "acknowledged", version: 2 };
  const pool = scriptedPool([[request], [updated], [], []]);
  const result = await recordOrganisationTransition(
    pool, input.receivingOrganisationId, request.id,
    { personId: "staff-001", membershipId: "membership-001" },
    { nextStatus: "acknowledged", expectedVersion: 1 }
  );
  assert.deepEqual(result, updated);
  assert.match(pool.calls[1].statement, /receiving_organisation_id = \\$2/);
  assert.match(pool.calls[1].statement, /FOR UPDATE/);
  assert.match(pool.calls[3].statement, /INSERT INTO blood.transition/);
  assert.match(pool.calls[4].statement, /INSERT INTO outbox.event/);
  assert.equal(pool.calls[5].statement, "COMMIT");
});


test("new submissions require an active facility and active blood service", async () => {
  const pool = scriptedPool([[request], []]);
  await assert.rejects(submitRequest(pool, "person-001", input), /DIRECTORY_SELECTION_UNAVAILABLE/);
  assert.match(pool.calls[2].statement, /f.status = 'active'/);
  assert.match(pool.calls[2].statement, /receiving.type = 'blood_service'/);
  assert.equal(pool.calls.at(-2).statement, "ROLLBACK");
  assert.equal(pool.calls.some(call => /INSERT INTO blood.transition/.test(call.statement)), false);
});

test("retries return the original request even if directory availability changed", async () => {
  const pool = scriptedPool([[], [request]]);
  const result = await submitRequest(pool, "person-001", input);
  assert.equal(result.created, false);
  assert.equal(pool.calls.some(call => /JOIN platform.organisation receiving/.test(call.statement)), false);
});
test("organisation transition locks and updates only a request in that receiving organisation", async () => {
  const current = { ...request, status: "acknowledged", version: 2 };
  const updated = { ...current, status: "coordinating", version: 3 };
  const pool = scriptedPool([[current], [updated], [], []]);
  const result = await recordOrganisationTransition(
    pool,
    "organisation-001",
    request.id,
    { personId: "staff-001", membershipId: "membership-001" },
    { nextStatus: "coordinating", expectedVersion: 2, reason: "Follow-up started" }
  );

  assert.deepEqual(result, updated);
  assert.match(pool.calls[1].statement, /receiving_organisation_id = \$2 FOR UPDATE/);
  assert.deepEqual(pool.calls[1].values, [request.id, "organisation-001"]);
  assert.match(pool.calls[2].statement, /receiving_organisation_id = \$4/);
  assert.deepEqual(pool.calls[2].values, [request.id, "coordinating", 3, "organisation-001"]);
  assert.match(pool.calls[3].statement, /INSERT INTO blood.transition/);
  assert.match(pool.calls[4].statement, /INSERT INTO outbox.event/);
  assert.equal(pool.calls[5].statement, "COMMIT");
});

test("organisation transition does not update a request outside the supplied organisation", async () => {
  const pool = scriptedPool([[]]);
  await assert.rejects(
    recordOrganisationTransition(
      pool,
      "another-organisation",
      request.id,
      { personId: "staff-001", membershipId: "membership-001" },
      { nextStatus: "acknowledged", expectedVersion: 1 }
    ),
    /REQUEST_NOT_FOUND/
  );
  assert.match(pool.calls[1].statement, /receiving_organisation_id = \$2 FOR UPDATE/);
  assert.equal(pool.calls.some(call => /UPDATE blood\.request/.test(call.statement)), false);
  assert.equal(pool.calls.at(-2).statement, "ROLLBACK");
});

test("organisation transition requires a caller-supplied staff context", async () => {
  const pool = scriptedPool([]);
  await assert.rejects(
    recordOrganisationTransition(pool, "organisation-001", request.id, { personId: "staff-001" }, {
      nextStatus: "acknowledged",
      expectedVersion: 1
    }),
    /INVALID_ACTOR/
  );
  await assert.rejects(
    recordOrganisationTransition(pool, "", request.id, { personId: "staff-001", membershipId: "membership-001" }, {
      nextStatus: "acknowledged",
      expectedVersion: 1
    }),
    /INVALID_ORGANISATION/
  );
  assert.equal(pool.calls.length, 0);
});
