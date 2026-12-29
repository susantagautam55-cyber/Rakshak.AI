import test from "node:test";
import assert from "node:assert/strict";
import { createHospitalBloodRouter } from "../src/http/hospital-blood-router.js";

function serviceStub() {
  const calls = [];
  return {
    calls,
    service: {
      async list(facilityId, limit, before) {
        calls.push({ method: "list", facilityId, limit, before });
        return { requests: [{ id: "request-1", status: "submitted" }], next: null };
      },
      async detail(facilityId, requestId) {
        calls.push({ method: "detail", facilityId, requestId });
        return requestId === "missing" ? null : {
          request: { id: requestId, status: "coordinating" },
          history: [{ sequence: 1, next_status: "submitted" }]
        };
      }
    }
  };
}

function authoriserStub() {
  const calls = [];
  return {
    calls,
    authoriser: {
      async requireFacilityMembership(input) {
        calls.push(input);
        if (input.personId !== "hospital-person-001" ||
            input.membershipId !== "hospital-membership-001" ||
            input.facilityId !== "facility-001") {
          throw new Error("MEMBERSHIP_NOT_AUTHORIZED");
        }
        return {
          personId: input.personId,
          membershipId: input.membershipId,
          organisationId: "hospital-organisation-001",
          facilityId: input.facilityId,
          role: "hospital_staff"
        };
      }
    }
  };
}

const base = "/api/v1/facilities/current/blood/requests";
const facilityContext = {
  principal: { personId: "hospital-person-001" },
  membershipId: "hospital-membership-001",
  facilityId: "facility-001"
};

test("hospital router requires an authoriser", () => {
  assert.throws(
    () => createHospitalBloodRouter(serviceStub().service),
    { message: "MEMBERSHIP_AUTHORISER_REQUIRED" }
  );
});

test("hospital queue verifies facility membership before listing", async () => {
  const stub = serviceStub();
  const auth = authoriserStub();
  const route = createHospitalBloodRouter(stub.service, auth.authoriser);
  assert.equal((await route("GET", base)).status, 401);
  assert.equal(stub.calls.length, 0);

  const result = await route(
    "GET",
    base + "?limit=10&beforeCreatedAt=2026-01-01T00%3A00%3A00.000001Z&beforeId=request-0",
    facilityContext
  );
  assert.equal(result.status, 200);
  assert.deepEqual(auth.calls[0], {
    personId: "hospital-person-001",
    membershipId: "hospital-membership-001",
    facilityId: "facility-001",
    allowedRoles: ["hospital_staff"]
  });
  assert.deepEqual(stub.calls[0], {
    method: "list",
    facilityId: "facility-001",
    limit: 10,
    before: { createdAt: "2026-01-01T00:00:00.000001Z", id: "request-0" }
  });
});

test("hospital request detail is limited to a verified facility membership", async () => {
  const stub = serviceStub();
  const auth = authoriserStub();
  const route = createHospitalBloodRouter(stub.service, auth.authoriser);
  const result = await route("GET", base + "/request-1", facilityContext);
  assert.equal(result.status, 200);
  assert.deepEqual(stub.calls[0], {
    method: "detail",
    facilityId: "facility-001",
    requestId: "request-1"
  });
  assert.equal((await route("GET", base + "/missing", facilityContext)).status, 404);
});

test("revoked or unrelated hospital membership is denied before data access", async () => {
  const stub = serviceStub();
  const auth = authoriserStub();
  const route = createHospitalBloodRouter(stub.service, auth.authoriser);
  const result = await route("GET", base, {
    ...facilityContext,
    membershipId: "another-membership"
  });
  assert.deepEqual(result, { status: 403, body: { error: "MEMBERSHIP_NOT_AUTHORIZED" } });
  assert.equal(stub.calls.length, 0);
});

test("invalid pagination is rejected before the hospital service is called", async () => {
  const stub = serviceStub();
  const auth = authoriserStub();
  const route = createHospitalBloodRouter(stub.service, auth.authoriser);
  assert.equal((await route("GET", base + "?limit=bad", facilityContext)).status, 400);
  assert.equal((await route("GET", base + "?beforeId=request-1", facilityContext)).status, 400);
  assert.equal(stub.calls.length, 0);
});

test("unknown paths, unsupported methods and malformed identifiers are rejected", async () => {
  const auth = authoriserStub();
  const route = createHospitalBloodRouter(serviceStub().service, auth.authoriser);
  assert.equal((await route("GET", "/api/v1/unknown", facilityContext)).status, 404);
  assert.equal((await route("DELETE", base, facilityContext)).status, 405);
  assert.equal((await route("GET", base + "/%E0%A4%A", facilityContext)).status, 400);
  assert.equal((await route("GET", "http://[invalid-url", facilityContext)).status, 400);
});
