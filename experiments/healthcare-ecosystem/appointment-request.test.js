"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createAppointmentRequest } = require("./appointment-request");

test("creates a pending simulated request for a hospital or clinician", () => {
  for (const providerId of ["demo-hospital-1", "demo-clinician-1"]) {
    assert.deepEqual(createAppointmentRequest({ id: "demo-request-1", providerId, isSimulated: true }), {
      id: "demo-request-1", providerId, isSimulated: true, status: "pending"
    });
  }
});

test("rejects non-simulated requests and invalid identifiers", () => {
  assert.throws(() => createAppointmentRequest({ id: "demo-request-1", providerId: "demo-hospital-1" }), /Only simulated/);
  assert.throws(() => createAppointmentRequest({ id: "request-1", providerId: "demo-hospital-1", isSimulated: true }), /Invalid request ID/);
  assert.throws(() => createAppointmentRequest({ id: "demo-request-1", providerId: "unknown", isSimulated: true }), /Unknown provider/);
});

test("does not accept pharmacy appointments", () => {
  assert.throws(() => createAppointmentRequest({ id: "demo-request-1", providerId: "demo-pharmacy-1", isSimulated: true }), /does not accept appointments/);
});
