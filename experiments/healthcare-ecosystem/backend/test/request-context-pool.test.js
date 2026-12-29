import test from "node:test";
import assert from "node:assert/strict";
import { createRequestContextPool } from "../src/storage/request-context-pool.js";

function poolStub(failure = null) {
  const calls = [];
  const client = {
    async query(statement, values) {
      calls.push(values === undefined ? { statement } : { statement, values });
      if (failure && statement === failure.statement) throw failure.error;
      return { rows: [] };
    },
    release(error) {
      calls.push({ statement: "RELEASE", error: Boolean(error) });
    }
  };
  return {
    calls,
    async connect() {
      calls.push({ statement: "CONNECT" });
      return client;
    }
  };
}

test("query runs inside a transaction with parameterised local identity context", async () => {
  const pool = poolStub();
  const scoped = createRequestContextPool(pool, {
    personId: "person-001",
    organisationId: "organisation-001"
  });

  await scoped.query("SELECT id FROM blood.request WHERE id = $1", ["request-001"]);

  assert.deepEqual(pool.calls, [
    { statement: "CONNECT" },
    { statement: "BEGIN" },
    { statement: "SELECT set_config($1, $2, true)", values: ["rakshak.person_id", "person-001"] },
    { statement: "SELECT set_config($1, $2, true)", values: ["rakshak.organisation_id", "organisation-001"] },
    { statement: "SELECT id FROM blood.request WHERE id = $1", values: ["request-001"] },
    { statement: "COMMIT" },
    { statement: "RELEASE", error: false }
  ]);
});

test("query rolls back when the scoped operation fails", async () => {
  const pool = poolStub({
    statement: "SELECT id FROM blood.request",
    error: new Error("QUERY_FAILED")
  });
  const scoped = createRequestContextPool(pool, { facilityId: "facility-001" });

  await assert.rejects(scoped.query("SELECT id FROM blood.request"), /QUERY_FAILED/);
  assert.equal(pool.calls.at(-2).statement, "ROLLBACK");
  assert.equal(pool.calls.at(-1).statement, "RELEASE");
});

test("connect sets local context after BEGIN and resets for the next transaction", async () => {
  const pool = poolStub();
  const scoped = createRequestContextPool(pool, { facilityId: "facility-001" });
  const client = await scoped.connect();

  await client.query("BEGIN");
  await client.query("SELECT id FROM blood.request");
  await client.query("COMMIT");
  await client.query("BEGIN");
  await client.query("SELECT id FROM blood.request");
  await client.query("ROLLBACK");
  client.release();

  const settings = pool.calls.filter(call => call.statement === "SELECT set_config($1, $2, true)");
  assert.equal(settings.length, 2);
  assert.deepEqual(settings[0].values, ["rakshak.facility_id", "facility-001"]);
  assert.deepEqual(settings[1].values, ["rakshak.facility_id", "facility-001"]);
});

test("only known non-empty identity context values are accepted", () => {
  const pool = poolStub();
  assert.throws(() => createRequestContextPool(pool, null), { message: "INVALID_REQUEST_CONTEXT" });
  assert.throws(() => createRequestContextPool(pool, { userId: "person-001" }), { message: "INVALID_REQUEST_CONTEXT" });
  assert.throws(() => createRequestContextPool(pool, { personId: "" }), { message: "INVALID_REQUEST_CONTEXT" });
  assert.throws(() => createRequestContextPool({}, { personId: "person-001" }), { message: "INVALID_DATABASE_POOL" });
  assert.equal(pool.calls.length, 0);
});
