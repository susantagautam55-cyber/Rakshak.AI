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

function authoriserStub() {
  const calls = [];
  return {
    calls,
    authoriser: {
      async requireOrganisationMembership(input) {
        calls.push(input);
        if (input.personId !== "staff-person-001" ||
            input.membershipId !== "membership-001" ||
            input.organisationId !== "blood-service-001") {
          throw new Error("MEMBERSHIP_NOT_AUTHORIZED");
        }
        return {
          personId: input.personId,
          membershipId: input.membershipId,
          organisationId: input.organisationId,
          role: "coordinator"
        };
      }
    }
  };
}

const base = "/api/v1/organisations/current/blood/requests";
const organisationContext = {
  principal: { personId: "staff-person-001" },
  membershipId: "membership-001",
  organisationId: "blood-service-001"
};
const staffContext = {
  ...organisationContext,
  body: {
    expectedVersion: 2,
    nextStatus: "coordinating",
    reason: "Follow-up started"
  }
};

test("coordinator router requires an authoriser", () => {
  assert.throws(
    () => createCoordinatorBloodRouter(serviceStub().service),
    { message: "MEMBERSHIP_AUTHORISER_REQUIRED" }
  );
});

test("coordinator queue verifies active membership before listing", async () => {
  const stub = serviceStub();
  const auth = authoriserStub();
  const route = createCoordinatorBloodRouter(stub.service, auth.authoriser);
  assert.equal((await route("GET", base)).status, 401);
  assert.equal(stub.calls.length, 0);

  const result = await route(
    "GET",
    base + "?limit=10&beforeCreatedAt=2026-01-01T00%3A00%3A00.000001Z&beforeId=request-0",
    organisationContext
  );
  assert.equal(result.status, 200);
  assert.deepEqual(auth.calls[0], {
    personId: "staff-person-001",
    membershipId: "membership-001",
    organisationId: "blood-service-001",
    allowedRoles: ["coordinator"]
  });
  assert.deepEqual(stub.calls[0], {
    method: "list",
    organisationId: "blood-service-001",
    limit: 10,
    before: { createdAt: "2026-01-01T00:00:00.000001Z", id: "request-0" }
  });
});

test("coordinator detail verifies membership before reading organisation data", async () => {
  const stub = serviceStub();
  const auth = authoriserStub();
  const route = createCoordinatorBloodRouter(stub.service, auth.authoriser);
  const result = await route("GET", base + "/request-1", organisationContext);
  assert.equal(result.status, 200);
  assert.deepEqual(stub.calls[0], {
    method: "detail",
    organisationId: "blood-service-001",
    requestId: "request-1"
  });
  assert.equal((await route("GET", base + "/missing", organisationContext)).status, 404);
});

test("coordinator transition uses the verified membership as its audit actor", async () => {
  const stub = serviceStub();
  const auth = authoriserStub();
  const route = createCoordinatorBloodRouter(stub.service, auth.authoriser);
  const url = base + "/request-1/transitions";

  assert.equal((await route("POST", url, {
    ...organisationContext,
    body: staffContext.body,
    principal: undefined
  })).status, 401);
  assert.equal((await route("POST", url, {
    ...staffContext,
    membershipId: "another-membership"
  })).status, 403);
  assert.equal(stub.calls.length, 0);

  const result = await route("POST", url, staffContext);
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
  const auth = authoriserStub();
  const route = createCoordinatorBloodRouter(stub.service, auth.authoriser);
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

test("membership and workflow conflicts map to client responses", async () => {
  const stub = serviceStub();
  const auth = authoriserStub();
  const route = createCoordinatorBloodRouter(stub.service, auth.authoriser);
  const denied = await route("GET", base, {
    ...organisationContext,
    membershipId: "revoked-membership"
  });
  assert.deepEqual(denied, { status: 403, body: { error: "MEMBERSHIP_NOT_AUTHORIZED" } });

  stub.service.transition = async () => { throw new Error("VERSION_CONFLICT"); };
  const conflict = await route("POST", base + "/request-1/transitions", staffContext);
  assert.deepEqual(conflict, { status: 409, body: { error: "VERSION_CONFLICT" } });
});

test("unknown paths, unsupported methods and malformed identifiers are rejected", async () => {
  const auth = authoriserStub();
  const route = createCoordinatorBloodRouter(serviceStub().service, auth.authoriser);
  assert.equal((await route("GET", "/api/v1/unknown", organisationContext)).status, 404);
  assert.equal((await route("DELETE", base, organisationContext)).status, 405);
  assert.equal((await route("GET", base + "/request-1/transitions", organisationContext)).status, 405);
  assert.equal((await route("GET", base + "/%E0%A4%A", organisationContext)).status, 400);
  assert.equal((await route("GET", "http://[invalid-url", organisationContext)).status, 400);
});
