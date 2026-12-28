"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createVisitRequest, updateVisitRequest } = require("./hospital-visit-queue");
const { getSlotCapacity, listSlotCandidates, confirmSlotRequests } = require("./hospital-slot-capacity");

const slot = { hospitalId: "demo-hospital-1", service: "outpatient", slot: "demo-morning", capacity: 2 };
const visit = id => createVisitRequest({ id, hospitalId: slot.hospitalId, service: slot.service, slot: slot.slot });

test("counts confirmed visits without reserving pending requests", () => {
  const requests = [updateVisitRequest(visit("1"), "confirmed"), visit("2")];
  const result = getSlotCapacity(slot, requests);
  assert.equal(result.available, 1);
  assert.equal(result.pending, 1);
  assert.equal(result.confirmed, 1);
  assert.equal(result.overCapacity, false);
});

test("reports over capacity and ignores cancelled and completed visits", () => {
  const confirmed = id => updateVisitRequest(visit(id), "confirmed");
  const requests = [confirmed("1"), confirmed("2"), confirmed("3"),
    updateVisitRequest(visit("4"), "cancelled"), updateVisitRequest(confirmed("5"), "completed")];
  const result = getSlotCapacity(slot, requests);
  assert.equal(result.available, 0);
  assert.equal(result.overCapacity, true);
  assert.equal(result.confirmed, 3);
});

test("lists independent copies of matching pending requests", () => {
  const requests = [visit("1"), updateVisitRequest(visit("2"), "confirmed")];
  const candidates = listSlotCandidates(slot, requests);
  assert.deepEqual(candidates.map(item => item.id), ["1"]);
  candidates[0].status = "cancelled";
  assert.equal(requests[0].status, "requested");
});

test("rejects invalid capacity, service and duplicate visits", () => {
  assert.throws(() => getSlotCapacity({ ...slot, capacity: -1 }, []));
  assert.throws(() => getSlotCapacity({ ...slot, capacity: 1.5 }, []));
  assert.throws(() => getSlotCapacity({ ...slot, service: "unknown" }, []));
  const first = visit("1");
  assert.throws(() => getSlotCapacity(slot, [first, first]));
  assert.throws(() => getSlotCapacity(slot, [{ ...first, isSimulated: false }]));
});

test("confirms selected requests without mutating the original queue", () => {
  const requests = [visit("1"), visit("2"), visit("3")];
  const updated = confirmSlotRequests(slot, requests, ["1", "3"]);
  assert.deepEqual(updated.map(item => item.status), ["confirmed", "requested", "confirmed"]);
  assert.equal(requests[0].status, "requested");
  assert.equal(getSlotCapacity(slot, updated).available, 0);
});

test("rejects invalid batches without changing the queue", () => {
  const requests = [visit("1"), visit("2"), visit("3")];
  assert.throws(() => confirmSlotRequests(slot, requests, ["1", "2", "3"]));
  assert.throws(() => confirmSlotRequests(slot, requests, ["1", "1"]));
  assert.throws(() => confirmSlotRequests(slot, requests, ["missing"]));
  assert.throws(() => confirmSlotRequests(slot, requests, null));
  assert.deepEqual(requests.map(item => item.status), ["requested", "requested", "requested"]);
});
