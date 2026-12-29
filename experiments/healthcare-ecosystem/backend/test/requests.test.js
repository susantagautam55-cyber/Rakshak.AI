import test from "node:test";
import assert from "node:assert/strict";
import { submitRequest, recordOrganisationTransition } from "../src/blood/requests.js";

function scriptedPool(poolResponses = [], transactionResponses = []) {
  const calls = [];
  const take = queue => {
    if (!queue.length) throw new Error("UNEXPECTED_QUERY");
    const response = queue.shift();
    if (response instanceof Error) throw response;
    return { rows: response };
  };
  const client = {
    async query(sql, values) {
      const statement = sql.trim();
      calls.push({ statement, values, connection: "client" });
      if (["BEGIN", "COMMIT", "ROLLBACK"].includes(statement)) return { rows: [] };
      return take(transactionResponses);
    },
    release() { calls.push({ statement: "RELEASE" }); }
  };
  return {
    calls,
    async query(sql, values) {
      calls.push({ statement: sql.trim(), values, connection: "pool" });
      return take(poolResponses);
    },
    async connect() { return client; }
  };
}

function directoryPool(activeRows = [{ id: "facility-001" }]) {
  const calls = [];
  return {
    calls,
    async query(sql, values) {
      calls.push({ statement: sql.trim(), values });
      return { rows: activeRows };
    }
  };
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

test("submission writes blood request, history and event before commit", async () => {
  const pool = scriptedPool([[]], [[request], [], [], []]);
  const organisationPool = directoryPool();
  const result = await submitRequest(pool, "person-001", input, organisationPool);
  assert.equal(result.created, true);
  assert.equal(result.request.id, request.id);

  const statements = pool.calls.map(call => call.statement);
  const requestInsert = statements.findIndex(statement => statement?.includes("INSERT INTO blood.request"));
  const historyInsert = statements.findIndex(statement => statement?.includes("INSERT INTO blood.transition"));
  const eventInsert = statements.findIndex(statement => statement?.includes("INSERT INTO outbox.event"));
  const auditInsert = statements.findIndex(statement => statement?.includes("INSERT INTO audit_outbox.event"));
  const commit = statements.indexOf("COMMIT");
  assert.ok(requestInsert < historyInsert);
  assert.ok(historyInsert < eventInsert);
  assert.ok(eventInsert < auditInsert);
  assert.ok(auditInsert < commit);
  assert.equal(statements.at(-1), "RELEASE");
  assert.match(organisationPool.calls[0].statement, /FROM directory\.facility/);
  assert.match(organisationPool.calls[0].statement, /receiving\.type = 'blood_service'/);
});

test("repeated submission returns the existing request without rechecking the directory", async () => {
  const pool = scriptedPool([[request]], []);
  const organisationPool = directoryPool([]);
  const result = await submitRequest(pool, "person-001", input, organisationPool);
  assert.equal(result.created, false);
  assert.equal(result.request.id, request.id);
  assert.equal(pool.calls.length, 1);
  assert.equal(organisationPool.calls.length, 0);
});

test("reusing a submission key with different details fails before opening a transaction", async () => {
  const pool = scriptedPool([[request]], []);
  await assert.rejects(submitRequest(pool, "person-001", {
    ...input, hospitalFacilityId: "another-facility"
  }, directoryPool()), /SUBMISSION_CONFLICT/);
  assert.equal(pool.calls.length, 1);
  assert.equal(pool.calls[0].connection, "pool");
});

test("event failure rolls back the submission", async () => {
  const pool = scriptedPool([[]], [[request], [], new Error("EVENT_FAILED")]);
  const organisationPool = directoryPool();
  await assert.rejects(
    submitRequest(pool, "person-001", input, organisationPool),
    /EVENT_FAILED/
  );
  assert.equal(pool.calls.at(-2).statement, "ROLLBACK");
  assert.equal(pool.calls.at(-1).statement, "RELEASE");
});

test("stale organisation transition does not write history", async () => {
  const pool = scriptedPool([], [[request]]);
  await assert.rejects(recordOrganisationTransition(
    pool, input.receivingOrganisationId, request.id,
    { personId: "staff-001", membershipId: "membership-001" },
    { nextStatus: "acknowledged", expectedVersion: 2 }
  ), /VERSION_CONFLICT/);
  assert.equal(pool.calls.at(-2).statement, "ROLLBACK");
});

test("organisation transition records the new version and event", async () => {
  const updated = { ...request, status: "acknowledged", version: 2 };
  const pool = scriptedPool([], [[request], [updated], [], [], []]);
  const result = await recordOrganisationTransition(
    pool, input.receivingOrganisationId, request.id,
    { personId: "staff-001", membershipId: "membership-001" },
    { nextStatus: "acknowledged", expectedVersion: 1 }
  );
  assert.deepEqual(result, updated);
  const statements = pool.calls.map(call => call.statement);
  assert.match(statements[1], /receiving_organisation_id = \$2/);
  assert.match(statements[1], /FOR UPDATE/);
  assert.match(statements[3], /INSERT INTO blood.transition/);
  assert.match(statements[4], /INSERT INTO outbox.event/);
  assert.match(statements[5], /INSERT INTO audit_outbox.event/);
  assert.equal(statements[6], "COMMIT");
});

test("new submissions require an active facility and active blood service", async () => {
  const pool = scriptedPool([[]], []);
  const organisationPool = directoryPool([]);
  await assert.rejects(
    submitRequest(pool, "person-001", input, organisationPool),
    /DIRECTORY_SELECTION_UNAVAILABLE/
  );
  assert.match(organisationPool.calls[0].statement, /facility\.status = 'active'/);
  assert.match(organisationPool.calls[0].statement, /receiving\.type = 'blood_service'/);
  assert.equal(pool.calls.length, 1);
});

test("retries return the original request even if directory availability changed", async () => {
  const pool = scriptedPool([[request]], []);
  const organisationPool = directoryPool([]);
  const result = await submitRequest(pool, "person-001", input, organisationPool);
  assert.equal(result.created, false);
  assert.equal(organisationPool.calls.length, 0);
});

test("organisation transition locks and updates only a request in that receiving organisation", async () => {
  const current = { ...request, status: "acknowledged", version: 2 };
  const updated = { ...current, status: "coordinating", version: 3 };
  const pool = scriptedPool([], [[current], [updated], [], [], []]);
  const result = await recordOrganisationTransition(
    pool,
    "organisation-001",
    request.id,
    { personId: "staff-001", membershipId: "membership-001" },
    { nextStatus: "coordinating", expectedVersion: 2, reason: "Follow-up started" }
  );

  assert.deepEqual(result, updated);
  assert.match(pool.calls[1].statement, /receiving_organisation_id = \$2/);
  assert.deepEqual(pool.calls[1].values, [request.id, "organisation-001"]);
  assert.match(pool.calls[2].statement, /receiving_organisation_id = \$4/);
  assert.deepEqual(pool.calls[2].values, [request.id, "coordinating", 3, "organisation-001"]);
  assert.match(pool.calls[3].statement, /INSERT INTO blood.transition/);
  assert.match(pool.calls[4].statement, /INSERT INTO outbox.event/);
  assert.match(pool.calls[5].statement, /INSERT INTO audit_outbox.event/);
  assert.equal(pool.calls[6].statement, "COMMIT");
});

test("organisation transition does not update a request outside the supplied organisation", async () => {
  const pool = scriptedPool([], [[]]);
  await assert.rejects(recordOrganisationTransition(
    pool, "another-organisation", request.id,
    { personId: "staff-001", membershipId: "membership-001" },
    { nextStatus: "acknowledged", expectedVersion: 1 }
  ), /REQUEST_NOT_FOUND/);
  assert.match(pool.calls[1].statement, /receiving_organisation_id = \$2/);
  assert.equal(pool.calls.some(call => call.statement?.includes("UPDATE blood.request")), false);
  assert.equal(pool.calls.at(-2).statement, "ROLLBACK");
});

test("organisation transition requires a caller-supplied staff context", async () => {
  const pool = scriptedPool([], []);
  await assert.rejects(
    recordOrganisationTransition(pool, "organisation-001", request.id, { personId: "staff-001" }, {
      nextStatus: "acknowledged", expectedVersion: 1
    }),
    /INVALID_ACTOR/
  );
  await assert.rejects(
    recordOrganisationTransition(pool, "", request.id, {
      personId: "staff-001", membershipId: "membership-001"
    }, { nextStatus: "acknowledged", expectedVersion: 1 }),
    /INVALID_ORGANISATION/
  );
  assert.equal(pool.calls.length, 0);
});

test("audit outbox failure rolls the request submission back", async () => {
  const pool = scriptedPool([[]], [[request], [], [], new Error("AUDIT_OUTBOX_FAILED")]);
  await assert.rejects(
    submitRequest(pool, "person-001", input, directoryPool()),
    /AUDIT_OUTBOX_FAILED/
  );
  assert.equal(pool.calls.at(-2).statement, "ROLLBACK");
  assert.equal(pool.calls.at(-1).statement, "RELEASE");
});
