"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { createStaffRoster, setStaffAvailability, listDutyCoordinators } = require("./staff-roster");
const { selectDutyCoordinators } = require("./blood-request-preview");

test("only on-duty coordinators can be assigned", () => {
  const roster = createStaffRoster("demo-red-cross", [
    { id: "a", role: "coordinator", availability: "on_duty" },
    { id: "b", role: "coordinator", availability: "on_duty" },
    { id: "s", role: "supervisor", availability: "on_duty" }
  ]);
  assert.deepEqual(selectDutyCoordinators(listDutyCoordinators(roster)), { coordinatorId: "a", backupId: "b" });
  const changed = setStaffAvailability(roster, "a", "unavailable");
  assert.equal(listDutyCoordinators(roster).length, 2);
  assert.equal(listDutyCoordinators(changed).length, 1);
  assert.throws(() => selectDutyCoordinators(listDutyCoordinators(changed)));
  assert.throws(() => setStaffAvailability(roster, "unknown", "on_duty"));
});

test("roster rejects duplicate staff and invalid roles", () => {
  const person = { id: "a", role: "coordinator", availability: "on_duty" };
  assert.throws(() => createStaffRoster("demo", [person, person]));
  assert.throws(() => createStaffRoster("demo", [{ ...person, role: "unknown" }]));
});

test("organization overview distinguishes backup due and manual review", () => {
  const { createBloodRequest, escalateBloodRequest, summarizeBloodRequest, cancelBloodRequest } = require("./blood-request-preview");
  const start = "2026-01-01T09:00:00.000Z";
  const backupTime = "2026-01-01T09:04:00.000Z";
  const reviewTime = "2026-01-01T09:08:00.000Z";
  const request = createBloodRequest({ id: "overview", coordinatorId: "a", backupId: "b", createdAt: start });
  assert.equal(summarizeBloodRequest(null, start).attention, "none");
  assert.equal(summarizeBloodRequest(request, start).attention, "none");
  assert.equal(summarizeBloodRequest(request, backupTime).attention, "backup_due");
  const escalated = escalateBloodRequest(request, backupTime);
  assert.equal(summarizeBloodRequest(escalated, reviewTime).attention, "manual_review_due");
  assert.equal(summarizeBloodRequest(cancelBloodRequest(escalated), reviewTime).attention, "none");
  assert.throws(() => summarizeBloodRequest(request, "invalid"));
});
