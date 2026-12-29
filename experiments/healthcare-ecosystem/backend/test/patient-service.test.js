import test from "node:test";
import assert from "node:assert/strict";
import { createPatientBloodService } from "../src/blood/patient-service.js";

test("patient directory combines active facilities and blood services", async () => {
  const calls = [];
  const pool = {
    async query(sql) {
      calls.push(sql);
      return sql.includes("directory.facility")
        ? { rows: [{ id: "facility-1", name: "Fictional Hospital" }] }
        : { rows: [{ id: "service-1", name: "Fictional Blood Service" }] };
    }
  };
  const service = createPatientBloodService(pool);
  const result = await service.directory();
  assert.deepEqual(result, {
    facilities: [{ id: "facility-1", name: "Fictional Hospital" }],
    bloodServices: [{ id: "service-1", name: "Fictional Blood Service" }]
  });
  assert.equal(calls.length, 2);
});

test("patient history requires a person context and uses the supplied person scope", async () => {
  let call;
  const pool = {
    async query(sql, params) {
      call = { sql, params };
      return { rows: [{ id: "request-1" }] };
    }
  };
  const service = createPatientBloodService(pool);
  const result = await service.list("person-1", 10);
  assert.deepEqual(result, { requests: [{ id: "request-1" }], next: null });
  assert.match(call.sql, /patient_person_id = \$1/);
  assert.deepEqual(call.params, ["person-1", null, null, 11]);
  await assert.rejects(service.list("", 10), /INVALID_PERSON/);
});

test("patient detail loads history only after the request matches the person", async () => {
  const calls = [];
  const pool = {
    async query(sql, params) {
      calls.push({ sql, params });
      if (sql.includes("FROM blood.request")) {
        return { rows: [{ id: "request-1", patient_person_id: "person-1" }] };
      }
      return { rows: [{ sequence: 1, next_status: "submitted" }] };
    }
  };
  const service = createPatientBloodService(pool);
  const result = await service.detail("person-1", "request-1");
  assert.deepEqual(result, {
    request: { id: "request-1", patient_person_id: "person-1" },
    history: [{ sequence: 1, next_status: "submitted" }]
  });
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0].params, ["request-1", "person-1"]);
  assert.deepEqual(calls[1].params, ["request-1"]);
});

test("patient detail does not read history for a request outside the person's scope", async () => {
  let calls = 0;
  const service = createPatientBloodService({
    async query() {
      calls++;
      return { rows: [] };
    }
  });
  assert.equal(await service.detail("person-2", "request-1"), null);
  assert.equal(calls, 1);
});

test("service requires a database query interface", () => {
  assert.throws(() => createPatientBloodService(null), /INVALID_DATABASE_POOL/);
});
