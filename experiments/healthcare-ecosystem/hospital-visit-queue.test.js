"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createVisitRequest, updateVisitRequest, summarizeHospitalVisits, listPendingHospitalVisits } = require("./hospital-visit-queue");

const hospitalId = "demo-hospital-1";
const details = { id: "visit-1", hospitalId, service: "outpatient", slot: "demo-morning" };

test("creates a simulated hospital visit request", () => {
  const request = createVisitRequest(details);
  assert.equal(request.status, "requested");
  assert.equal(request.isSimulated, true);
});

test("rejects unknown hospitals and services", () => {
  assert.throws(() => createVisitRequest({ ...details, hospitalId: "demo-pharmacy-1" }));
  assert.throws(() => createVisitRequest({ ...details, service: "unknown" }));
  assert.throws(() => createVisitRequest({ ...details, slot: "" }));
});

test("tracks confirmation and completion without changing the original", () => {
  const request = createVisitRequest(details);
  const confirmed = updateVisitRequest(request, "confirmed");
  const completed = updateVisitRequest(confirmed, "completed");
  assert.equal(request.status, "requested");
  assert.equal(completed.status, "completed");
  assert.throws(() => updateVisitRequest(request, "completed"));
  assert.throws(() => updateVisitRequest(completed, "confirmed"));
});

test("summarizes simulated visits and rejects duplicate IDs", () => {
  const first = createVisitRequest(details);
  const second = updateVisitRequest(createVisitRequest({ ...details, id: "visit-2" }), "cancelled");
  const summary = summarizeHospitalVisits(hospitalId, [first, second]);
  assert.equal(summary.total, 2);
  assert.deepEqual(summary.counts, { requested: 1, confirmed: 0, completed: 0, cancelled: 1 });
  assert.throws(() => summarizeHospitalVisits(hospitalId, [first, first]));
  assert.throws(() => summarizeHospitalVisits(hospitalId, [{ ...first, isSimulated: false }]));
});

test("lists only pending visits and returns independent copies", () => {
  const first = createVisitRequest(details);
  const second = updateVisitRequest(createVisitRequest({ ...details, id: "visit-2" }), "confirmed");
  const pending = listPendingHospitalVisits(hospitalId, [first, second]);
  assert.deepEqual(pending.map(visit => visit.id), ["visit-1"]);
  pending[0].status = "cancelled";
  assert.equal(first.status, "requested");
  assert.throws(() => listPendingHospitalVisits(hospitalId, [first, first]));
});
