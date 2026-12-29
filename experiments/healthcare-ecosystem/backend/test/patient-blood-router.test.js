import test from "node:test";
import assert from "node:assert/strict";
import { createPatientBloodRouter } from "../src/http/patient-blood-router.js";

function serviceStub() {
  const calls = [];
  return {
    calls,
    service: {
      async directory() {
        calls.push({ method: "directory" });
        return {
          facilities: [{ id: "facility-1", name: "Fictional Hospital" }],
          bloodServices: [{ id: "service-1", name: "Fictional Blood Service" }]
        };
      },
      async submit(personId, input) {
        calls.push({ method: "submit", personId, input });
        return { request: { id: "request-1", status: "submitted" }, created: true };
      },
      async list(personId, limit, before) {
        calls.push({ method: "list", personId, limit, before });
        return { requests: [], next: null };
      },
      async detail(personId, requestId) {
        calls.push({ method: "detail", personId, requestId });
        return requestId === "missing" ? null : {
          request: { id: requestId, status: "submitted" },
          history: [{ sequence: 1, next_status: "submitted" }]
        };
      }
    }
  };
}

test("directory endpoints return participating facilities and blood services", async () => {
  const stub = serviceStub();
  const route = createPatientBloodRouter(stub.service);
  assert.deepEqual(await route("GET", "/api/v1/directory/facilities"), {
    status: 200,
    body: { facilities: [{ id: "facility-1", name: "Fictional Hospital" }] }
  });
  assert.deepEqual(await route("GET", "/api/v1/directory/blood-services"), {
    status: 200,
    body: { bloodServices: [{ id: "service-1", name: "Fictional Blood Service" }] }
  });
  assert.equal(stub.calls.length, 2);
});

test("patient submission requires a person context and accepts only request selection fields", async () => {
  const stub = serviceStub();
  const route = createPatientBloodRouter(stub.service);
  const input = {
    submissionKey: "  key-001  ",
    hospitalFacilityId: " facility-1 ",
    receivingOrganisationId: " service-1 ",
    patientPersonId: "person-from-browser",
    phone: "not-collected"
  };
  const denied = await route("POST", "/api/v1/blood/requests", { body: input });
  assert.equal(denied.status, 401);

  const result = await route("POST", "/api/v1/blood/requests", {
    personId: "person-from-session",
    body: input
  });
  assert.equal(result.status, 201);
  assert.deepEqual(stub.calls[0], {
    method: "submit",
    personId: "person-from-session",
    input: {
      submissionKey: "key-001",
      hospitalFacilityId: "facility-1",
      receivingOrganisationId: "service-1"
    }
  });
});

test("identical submission retries return success without creating another request", async () => {
  const stub = serviceStub();
  stub.service.submit = async () => ({ request: { id: "request-1" }, created: false });
  const route = createPatientBloodRouter(stub.service);
  const result = await route("POST", "/api/v1/blood/requests", {
    personId: "person-1",
    body: { submissionKey: "key", hospitalFacilityId: "facility-1", receivingOrganisationId: "service-1" }
  });
  assert.equal(result.status, 200);
  assert.equal(result.body.created, false);
});

test("patient history uses the supplied person and bounded cursor", async () => {
  const stub = serviceStub();
  const route = createPatientBloodRouter(stub.service);
  const result = await route(
    "GET",
    "/api/v1/blood/requests?limit=10&beforeCreatedAt=2026-01-01T00%3A00%3A00.000001Z&beforeId=request-0",
    { personId: "person-1" }
  );
  assert.equal(result.status, 200);
  assert.deepEqual(stub.calls[0], {
    method: "list",
    personId: "person-1",
    limit: 10,
    before: { createdAt: "2026-01-01T00:00:00.000001Z", id: "request-0" }
  });
});

test("invalid request bodies, limits and partial cursors return client errors", async () => {
  const route = createPatientBloodRouter(serviceStub().service);
  const context = { personId: "person-1" };
  assert.equal((await route("POST", "/api/v1/blood/requests", { ...context, body: {} })).status, 400);
  assert.equal((await route("GET", "/api/v1/blood/requests?limit=bad", context)).status, 400);
  assert.equal((await route("GET", "/api/v1/blood/requests?beforeId=request-1", context)).status, 400);
});

test("patient detail returns history only for a matching patient request", async () => {
  const stub = serviceStub();
  const route = createPatientBloodRouter(stub.service);
  const result = await route("GET", "/api/v1/blood/requests/request-1", { personId: "person-1" });
  assert.equal(result.status, 200);
  assert.equal(stub.calls[0].personId, "person-1");
  const missing = await route("GET", "/api/v1/blood/requests/missing", { personId: "person-1" });
  assert.equal(missing.status, 404);
  assert.equal((await route("GET", "/api/v1/blood/requests/request-1")).status, 401);
});

test("unknown routes and unsupported methods are rejected", async () => {
  const route = createPatientBloodRouter(serviceStub().service);
  assert.equal((await route("GET", "/api/v1/unknown")).status, 404);
  assert.equal((await route("DELETE", "/api/v1/blood/requests", { personId: "person-1" })).status, 405);
  assert.equal((await route("POST", "/api/v1/directory/facilities")).status, 405);
  assert.equal((await route("GET", "/api/v1/blood/requests/%E0%A4%A", { personId: "person-1" })).status, 400);
});
