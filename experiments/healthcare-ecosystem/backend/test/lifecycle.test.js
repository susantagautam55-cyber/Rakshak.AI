import test from "node:test";
import assert from "node:assert/strict";
import { canTransition, proposeTransition } from "../src/blood/lifecycle.js";

test("request follows the coordination lifecycle", () => {
  let request = { id: "request-001", status: "submitted", version: 1 };
  for (const status of ["acknowledged", "coordinating", "ready_for_collection", "closed"]) {
    request = proposeTransition(request, status, request.version);
  }
  assert.equal(request.status, "closed");
  assert.equal(request.version, 5);
});

test("terminal requests cannot advance", () => {
  for (const status of ["closed", "cancelled", "expired"]) {
    assert.equal(canTransition(status, "acknowledged"), false);
  }
});

test("conflicting versions are rejected without changing the request", () => {
  const request = { id: "request-001", status: "submitted", version: 2 };
  assert.throws(() => proposeTransition(request, "acknowledged", 1), /VERSION_CONFLICT/);
  assert.equal(request.status, "submitted");
  assert.equal(request.version, 2);
});

test("invalid transitions and versions are rejected", () => {
  const request = { status: "submitted", version: 1 };
  assert.throws(() => proposeTransition(request, "closed", 1), /INVALID_TRANSITION/);
  assert.throws(() => proposeTransition(request, "acknowledged", 0), /INVALID_VERSION/);
  assert.equal(canTransition("unknown", "closed"), false);
});
test("ready for collection requires coordination to be underway", () => {
  const request = { id: "request-002", status: "acknowledged", version: 2 };
  assert.equal(canTransition("acknowledged", "coordinating"), true);
  assert.equal(canTransition("coordinating", "ready_for_collection"), true);
  assert.equal(canTransition("acknowledged", "ready_for_collection"), false);
  assert.throws(() => proposeTransition(request, "ready_for_collection", 2), /INVALID_TRANSITION/);
});
