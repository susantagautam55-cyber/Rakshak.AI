import test from "node:test";
import assert from "node:assert/strict";
import { createCoordinatorBloodRouter } from "../src/http/coordinator-blood-router.js";

function serviceStub() {
  const calls = [];
  return {
    calls,
    service: {
      async list(organisationId, limit, before) {
        calls.push({ method: "list", organisationId, limit, before });
        return { requests: [{ id: "request-1", status: "submitted" }], next: null };
      },
      async detail(organisationId, requestId) {
        calls.push({ method: "detail", organisationId, requestId });
        return requestId === "missing" ? null : {
          request: { id: requestId, status: "coordinating" },
          history: [{ sequence: 1, next_status: "submitted" }]
        };
      },
      async transition(organisationId, requestId, actor, input) {
        calls.push({ method: "transition", organisationId, requestId, actor, input });
        return { id: requestId, status: input.nextStatus, version: input.expectedVersion + 1 };
      }
    }
  };
}

const base = "/api/v1/organisations/current/blood/requests";
const organisationContext = { organisationId: "blood-service-001" };
const staffContext = {
  ...organisationContext,
  actor: { personId: "staff-person-001", membershipId: "membership-001" }
};

test("coordinator queue requires organisation context and passes bounded pagination", async () => {
  const stub = serviceStub();
  const route = createCoordinatorBloodRouter(stub.service);
  const denied = await route("GET", base);
  assert.equal(denied.status, 401);
  assert.equal(stub.calls.length, 0);

  const result = await route(
    "GET",
    base + "?limit=10&beforeCreatedAt=2026-01-01T00%3A00%3A00.000001Z&beforeId=request-0",
    organisationContext
  );
  assert.equal(result.status, 200);
  assert.deepEqual(stub.calls[0], {
    method: "list",
    organisationId: "blood-service-001",
    limit: 10,
    before: { createdAt: "2026-01-01T00:00:00.000001Z", id: "request-0" }
  });
});

test("coordinator detail is scoped to the supplied organisation", async () => {
  const stub = serviceStub();
  const route = createCoordinatorBloodRouter(stub.service);
  const result = await route("GET", base + "/request-1", organisationContext);
  assert.equal(result.status, 200);
  assert.deepEqual(stub.calls[0], {
    method: "detail",
    organisationId: "blood-service-001",
    requestId: "request-1"
  });
  assert.equal((await route("GET", base + "/missing", organisationContext)).status, 404);
});

test("coordinator transition requires organisation and staff context", async () => {
  const stub = serviceStub();
  const route = createCoordinatorBloodRouter(stub.service);
  const url = base + "/request-1/transitions";
  const body = {
    expectedVersion: 2,
    nextStatus: "coordinating",
    reason: "Follow-up started"
  };

  assert.equal((await route("POST", url, { ...organisationContext, body })).status, 401);
  assert.equal((await route("POST", url, {
    ...organisationContext,
    actor: { personId: "staff-person-001" },
    body
  })).status, 401);
  assert.equal(stub.calls.length, 0);

  const result = await route("POST", url, { ...staffContext, body });
  assert.equal(result.status, 200);
  assert.deepEqual(stub.calls[0], {
    method: "transition",
    organisationId: "blood-service-001",
    requestId: "request-1",
    actor: { personId: "staff-person-001", membershipId: "membership-001" },
    input: {
      expectedVersion: 2,
      nextStatus: "coordinating",
      reason: "Follow-up started"
    }
  });
});

test("invalid pagination and transition bodies are rejected before service calls", async () => {
  const stub = serviceStub();
  const route = createCoordinatorBloodRouter(stub.service);
  assert.equal((await route("GET", base + "?limit=bad", organisationContext)).status, 400);
  assert.equal((await route("GET", base + "?beforeId=request-1", organisationContext)).status, 400);
  assert.equal((await route("POST", base + "/request-1/transitions", {
    ...staffContext,
    body: { expectedVersion: 0, nextStatus: "coordinating" }
  })).status, 400);
  assert.equal((await route("POST", base + "/request-1/transitions", {
    ...staffContext,
    body: { expectedVersion: 2, nextStatus: "coordinating", reason: "x".repeat(501) }
  })).status, 400);
  assert.equal(stub.calls.length, 0);
});

test("coordinator router maps version and transition conflicts to client responses", async () => {
  const stub = serviceStub();
  stub.service.transition = async () => { throw new Error("VERSION_CONFLICT"); };
  const route = createCoordinatorBloodRouter(stub.service);
  const result = await route("POST", base + "/request-1/transitions", {
    ...staffContext,
    body: { expectedVersion: 2, nextStatus: "coordinating" }
  });
  assert.deepEqual(result, { status: 409, body: { error: "VERSION_CONFLICT" } });
});

test("unknown paths, unsupported methods and malformed request identifiers are rejected", async () => {
  const route = createCoordinatorBloodRouter(serviceStub().service);
  assert.equal((await route("GET", "/api/v1/unknown", organisationContext)).status, 404);
  assert.equal((await route("DELETE", base, organisationContext)).status, 405);
  assert.equal((await route("GET", base + "/request-1/transitions", organisationContext)).status, 405);
  assert.equal((await route("GET", base + "/%E0%A4%A", organisationContext)).status, 400);
  assert.equal((await route("GET", "http://[invalid-url", organisationContext)).status, 400);
});
