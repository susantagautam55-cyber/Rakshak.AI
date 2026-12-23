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

test("blood queue prioritizes overdue requests and preserves independent updates", () => {
  const { createBloodRequest, upsertBloodRequest, listBloodQueue, cancelBloodRequest } = require("./blood-request-preview");
  const start = "2026-01-01T09:00:00.000Z";
  const later = "2026-01-01T09:04:00.000Z";
  const first = createBloodRequest({ id: "first", coordinatorId: "a", backupId: "b", createdAt: start });
  const second = createBloodRequest({ id: "second", coordinatorId: "a", backupId: "b", createdAt: later });
  const original = upsertBloodRequest(upsertBloodRequest([], first), second);
  assert.deepEqual(listBloodQueue(original, later).map(item => item.id), ["first", "second"]);
  const updated = upsertBloodRequest(original, cancelBloodRequest(first));
  assert.equal(original[0].status, "submitted");
  assert.deepEqual(listBloodQueue(updated, later).map(item => item.id), ["second"]);
  assert.equal(listBloodQueue(updated, later, true).length, 2);
  assert.throws(() => upsertBloodRequest([], { id: "real" }));
});

test("workload counts active and terminal requests separately", () => {
  const { createBloodRequest, cancelBloodRequest, summarizeBloodQueue } = require("./blood-request-preview");
  const start = "2026-01-01T09:00:00.000Z";
  const later = "2026-01-01T09:04:00.000Z";
  const first = createBloodRequest({ id: "first", coordinatorId: "a", backupId: "b", createdAt: start });
  const second = createBloodRequest({ id: "second", coordinatorId: "a", backupId: "b", createdAt: start });
  const counts = summarizeBloodQueue([first, cancelBloodRequest(second)], later);
  assert.equal(counts.total, 2);
  assert.equal(counts.active, 1);
  assert.equal(counts.attention, 1);
  assert.equal(counts.cancelled, 1);
  assert.equal(counts.submitted, 1);
  assert.equal(summarizeBloodQueue([], start).total, 0);
});

test("workload ranking counts pending primary alerts and active owners", () => {
  const { summarizeStaffWorkload, rankDutyCoordinators } = require("./staff-roster");
  const { createBloodRequest, cancelBloodRequest } = require("./blood-request-preview");
  const roster = createStaffRoster("demo", [
    { id: "a", role: "coordinator", availability: "on_duty" },
    { id: "b", role: "coordinator", availability: "on_duty" },
    { id: "s", role: "supervisor", availability: "on_duty" }
  ]);
  const request = createBloodRequest({ id: "request", coordinatorId: "a", backupId: "b", createdAt: "2026-01-01T09:00:00Z" });
  assert.deepEqual(rankDutyCoordinators(roster, [request]).map(person => person.id), ["b", "a"]);
  assert.equal(summarizeStaffWorkload(roster, [request]).unassigned, 1);
  assert.deepEqual(rankDutyCoordinators(roster, [cancelBloodRequest(request)]).map(person => person.id), ["a", "b"]);
  assert.deepEqual(rankDutyCoordinators(setStaffAvailability(roster, "b", "unavailable"), [request]).map(person => person.id), ["a"]);
});

test("workload follows accepted ownership and ignores completed requests", () => {
  const { summarizeStaffWorkload } = require("./staff-roster");
  const { createBloodRequest, acknowledgeBloodRequest, handoverBloodRequest, acceptBloodHandover, cancelBloodRequest } = require("./blood-request-preview");
  const { updateDelivery } = require("./message-contract");
  const roster = createStaffRoster("demo", [
    { id: "a", role: "coordinator", availability: "on_duty" },
    { id: "b", role: "coordinator", availability: "on_duty" }
  ]);
  const now = "2026-01-01T09:00:00Z";
  let request = createBloodRequest({ id: "request", coordinatorId: "a", backupId: "b", createdAt: now });
  request = { ...request, message: updateDelivery(updateDelivery(request.message, "sent"), "delivered") };
  request = acknowledgeBloodRequest(request, "a", roster.members);
  request = handoverBloodRequest(request, "a", "b", roster.members, "Shift change", now);
  assert.equal(summarizeStaffWorkload(roster, [request]).members[0].assigned, 1);
  request = acceptBloodHandover(request, "b", roster.members, now);
  assert.equal(summarizeStaffWorkload(roster, [request]).members[1].assigned, 1);
  assert.equal(summarizeStaffWorkload(roster, [cancelBloodRequest(request)]).members[1].assigned, 0);
});

test("escalated requests count both pending coordinator alerts", () => {
  const { summarizeStaffWorkload } = require("./staff-roster");
  const { createBloodRequest, escalateBloodRequest, cancelBloodRequest } = require("./blood-request-preview");
  const roster = createStaffRoster("demo", [
    { id: "a", role: "coordinator", availability: "on_duty" },
    { id: "b", role: "coordinator", availability: "on_duty" }
  ]);
  const request = createBloodRequest({ id: "request", coordinatorId: "a", backupId: "b", createdAt: "2026-01-01T09:00:00Z" });
  const escalated = escalateBloodRequest(request, "2026-01-01T09:04:00Z");
  const summary = summarizeStaffWorkload(roster, [escalated]);
  assert.equal(summary.unassigned, 1);
  assert.deepEqual(summary.members.map(person => person.awaitingAcknowledgment), [1, 1]);
  assert.deepEqual(summarizeStaffWorkload(roster, [cancelBloodRequest(escalated)]).members.map(person => person.awaitingAcknowledgment), [0, 0]);
});

test("workload selection requires two distinct on-duty coordinators", () => {
  const { selectWorkloadCoordinators } = require("./staff-roster");
  const { createBloodRequest } = require("./blood-request-preview");
  const roster = createStaffRoster("demo", [
    { id: "a", role: "coordinator", availability: "on_duty" },
    { id: "b", role: "coordinator", availability: "on_duty" },
    { id: "c", role: "coordinator", availability: "on_duty" }
  ]);
  const request = createBloodRequest({ id: "request", coordinatorId: "a", backupId: "b", createdAt: "2026-01-01T09:00:00Z" });
  assert.deepEqual(selectWorkloadCoordinators(roster, [request]), { coordinatorId: "b", backupId: "c" });
  assert.throws(() => selectWorkloadCoordinators(setStaffAvailability(setStaffAvailability(roster, "a", "unavailable"), "b", "unavailable"), []));
});
