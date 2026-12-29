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

const base = "/api/v1/facilities/current/blood/requests";
const facilityContext = { facilityId: "facility-001" };

test("hospital queue requires facility context and passes bounded pagination", async () => {
  const stub = serviceStub();
  const route = createHospitalBloodRouter(stub.service);
  assert.equal((await route("GET", base)).status, 401);
  assert.equal(stub.calls.length, 0);

  const result = await route(
    "GET",
    base + "?limit=10&beforeCreatedAt=2026-01-01T00%3A00%3A00.000001Z&beforeId=request-0",
    facilityContext
  );
  assert.equal(result.status, 200);
  assert.deepEqual(stub.calls[0], {
    method: "list",
    facilityId: "facility-001",
    limit: 10,
    before: { createdAt: "2026-01-01T00:00:00.000001Z", id: "request-0" }
  });
});

test("hospital request detail is limited to the selected facility", async () => {
  const stub = serviceStub();
  const route = createHospitalBloodRouter(stub.service);
  const result = await route("GET", base + "/request-1", facilityContext);
  assert.equal(result.status, 200);
  assert.deepEqual(stub.calls[0], {
    method: "detail",
    facilityId: "facility-001",
    requestId: "request-1"
  });
  assert.equal((await route("GET", base + "/missing", facilityContext)).status, 404);
});

test("invalid pagination is rejected before the hospital service is called", async () => {
  const stub = serviceStub();
  const route = createHospitalBloodRouter(stub.service);
  assert.equal((await route("GET", base + "?limit=bad", facilityContext)).status, 400);
  assert.equal((await route("GET", base + "?beforeId=request-1", facilityContext)).status, 400);
  assert.equal(stub.calls.length, 0);
});

test("unknown paths, unsupported methods and malformed identifiers are rejected", async () => {
  const route = createHospitalBloodRouter(serviceStub().service);
  assert.equal((await route("GET", "/api/v1/unknown", facilityContext)).status, 404);
  assert.equal((await route("DELETE", base, facilityContext)).status, 405);
  assert.equal((await route("GET", base + "/%E0%A4%A", facilityContext)).status, 400);
  assert.equal((await route("GET", "http://[invalid-url", facilityContext)).status, 400);
});
