"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {
  selectDutyCoordinators,
  selectRequestMessage,
  createBloodRequest,
  acknowledgeBloodRequest,
  escalateBloodRequest,
  markArrangementsReady,
  closeBloodRequest,
  cancelBloodRequest,
  recordBloodDelivery,
  retryBloodDelivery,
  recordManualFallback,
  recordFallbackOutcome,
  handoverBloodRequest,
  acceptBloodHandover,
  cancelBloodHandover,
  expireBloodHandover,
  resolveBloodHandoverReview,
  markUnattendedBloodRequest,
  summarizeBloodRequest,
  upsertBloodRequest,
  listBloodQueue,
  summarizeBloodQueue
} = require("./blood-request-preview");
const { createStaffRoster, listDutyCoordinators } = require("./staff-roster");

const start = "2026-01-01T09:00:00.000Z";
const backupAt = "2026-01-01T09:04:00.000Z";
const manualReviewAt = "2026-01-01T09:08:00.000Z";

function makeRoster() {
  return createStaffRoster("demo-red-cross", [
    { id: "staff-a", role: "coordinator", availability: "on_duty" },
    { id: "staff-b", role: "coordinator", availability: "on_duty" },
    { id: "staff-c", role: "coordinator", availability: "unavailable" },
    { id: "supervisor", role: "supervisor", availability: "on_duty" }
  ]);
}

function makeRequest(id = "blood-1") {
  return createBloodRequest({
    id,
    coordinatorId: "staff-a",
    backupId: "staff-b",
    createdAt: start
  });
}

function deliverPrimary(request) {
  request = recordBloodDelivery(request, "staff-a", "sent");
  return recordBloodDelivery(request, "staff-a", "delivered");
}

function deliverBackup(request) {
  request = recordBloodDelivery(request, "staff-b", "sent");
  return recordBloodDelivery(request, "staff-b", "delivered");
}

test("coordinator selection excludes supervisors and requires two on-duty coordinators", () => {
  const roster = makeRoster();
  assert.deepEqual(
    selectDutyCoordinators(listDutyCoordinators(roster)),
    { coordinatorId: "staff-a", backupId: "staff-b" }
  );
  assert.throws(() => selectDutyCoordinators(roster.members), /Coordinator roster/);
  assert.throws(() => selectDutyCoordinators([
    { id: "staff-a", role: "coordinator", availability: "on_duty" },
    { id: "staff-a", role: "coordinator", availability: "on_duty" }
  ]), /Unique coordinator IDs/);
  assert.throws(() => selectDutyCoordinators([
    { id: "staff-a", role: "coordinator", availability: "on_duty" }
  ]), /Two on-duty coordinators/);
});

test("request creation validates both coordinator IDs and the timestamp", () => {
  assert.throws(() => createBloodRequest({ ...makeRequest(), coordinatorId: "" }), /Primary coordinator/);
  assert.throws(() => createBloodRequest({
    id: "same", coordinatorId: "staff-a", backupId: "staff-a", createdAt: start
  }), /Distinct backup/);
  assert.throws(() => createBloodRequest({
    id: "invalid-time", coordinatorId: "staff-a", backupId: "staff-b", createdAt: "invalid"
  }), /timestamp/);
});

test("role selection always returns that role's alert, never the other role's alert", () => {
  const request = makeRequest();
  assert.equal(selectRequestMessage(request, "primary").recipientId, "staff-a");
  assert.equal(selectRequestMessage(request, "primary").message.id, "blood-1:primary");
  assert.equal(selectRequestMessage(request, "backup").recipientId, "staff-b");
  assert.equal(selectRequestMessage(request, "backup").message, null);
  assert.deepEqual(selectRequestMessage(request, "patient"), { recipientId: null, message: null });

  const escalated = escalateBloodRequest(request, backupAt);
  assert.equal(selectRequestMessage(escalated, "primary").message.id, "blood-1:primary");
  assert.equal(selectRequestMessage(escalated, "backup").message.id, "blood-1:backup");
});

test("only an on-duty coordinator with a delivered alert can acknowledge", () => {
  const roster = makeRoster();
  const request = makeRequest();
  assert.throws(() => acknowledgeBloodRequest(request, "staff-a", roster.members), /delivered alert/);
  assert.throws(() => acknowledgeBloodRequest(request, "supervisor", roster.members), /on-duty coordinator/);

  const acknowledged = acknowledgeBloodRequest(deliverPrimary(request), "staff-a", roster.members);
  assert.equal(acknowledged.status, "acknowledged");
  assert.equal(acknowledged.ownerId, "staff-a");
  assert.equal(acknowledged.acknowledgedBy, "staff-a");
  assert.equal(acknowledged.message.responseState, "acknowledged");
  assert.throws(() => acknowledgeBloodRequest(acknowledged, "staff-a", roster.members), /not awaiting acknowledgment/);
});

test("the backup can acknowledge only after escalation and successful delivery", () => {
  const roster = makeRoster();
  const escalated = escalateBloodRequest(makeRequest(), backupAt);
  assert.throws(() => acknowledgeBloodRequest(escalated, "staff-b", roster.members), /delivered alert/);
  const acknowledged = acknowledgeBloodRequest(deliverBackup(escalated), "staff-b", roster.members);
  assert.equal(acknowledged.ownerId, "staff-b");
  assert.equal(acknowledged.backupMessage.responseState, "acknowledged");
});

test("escalation becomes due at four minutes and cannot be repeated", () => {
  const request = makeRequest();
  assert.throws(() => escalateBloodRequest(request, "2026-01-01T09:03:59.999Z"), /not due/);
  const escalated = escalateBloodRequest(request, backupAt);
  assert.equal(escalated.message.responseState, "escalated");
  assert.equal(escalated.backupMessage.recipientId, "staff-b");
  assert.equal(escalated.backupMessage.createdAt, backupAt);
  assert.throws(() => escalateBloodRequest(escalated, manualReviewAt), /cannot be escalated/);
});

test("manual review is due four minutes after the backup alert", () => {
  const escalated = escalateBloodRequest(makeRequest(), backupAt);
  assert.equal(summarizeBloodRequest(escalated, "2026-01-01T09:07:59.999Z").attention, "none");
  assert.equal(summarizeBloodRequest(escalated, manualReviewAt).attention, "manual_review_due");
  assert.throws(() => markUnattendedBloodRequest(escalated, "2026-01-01T09:07:59.999Z"), /not due/);
  const flagged = markUnattendedBloodRequest(escalated, manualReviewAt);
  assert.equal(flagged.unattendedAt, manualReviewAt);
  assert.equal(summarizeBloodRequest(flagged, manualReviewAt).attention, "manual_review");
  assert.throws(() => markUnattendedBloodRequest(flagged, "2026-01-01T09:09:00.000Z"), /already flagged/);
});

test("delivery transitions and retry limits are enforced independently for each recipient", () => {
  let request = makeRequest();
  assert.throws(() => recordBloodDelivery(request, "unknown", "sent"), /Unknown notification recipient/);
  assert.throws(() => recordBloodDelivery(request, "staff-a", "delivered"), /Invalid delivery transition/);
  request = recordBloodDelivery(request, "staff-a", "failed");
  assert.throws(() => retryBloodDelivery(request, "staff-b", makeRoster().members), /Unknown notification recipient/);
  assert.throws(() => retryBloodDelivery(request, "staff-a"), /assigned on-duty coordinator/);
  const offDuty = makeRoster().members.map(person => person.id === "staff-a" ? { ...person, availability: "unavailable" } : person);
  assert.throws(() => retryBloodDelivery(request, "staff-a", offDuty), /assigned on-duty coordinator/);

  for (let attempt = 2; attempt <= 3; attempt++) {
    request = retryBloodDelivery(request, "staff-a", makeRoster().members);
    assert.equal(request.message.attempts, attempt);
    request = recordBloodDelivery(request, "staff-a", "failed");
  }
  assert.throws(() => retryBloodDelivery(request, "staff-a", makeRoster().members), /Retry limit reached/);
});

test("manual fallback requires a reason and records one outcome", () => {
  const request = makeRequest();
  assert.throws(() => recordManualFallback(request, "   "), /Fallback reason/);
  const fallback = recordManualFallback(request, "Call the existing hospital contact");
  assert.equal(summarizeBloodRequest(fallback, start).attention, "manual_contact_pending");
  assert.throws(() => recordManualFallback(fallback, "Another reason"), /already requested/);
  const outcome = recordFallbackOutcome(fallback, "unreachable", "No response through the manual contact path");
  assert.equal(outcome.fallbackOutcome, "unreachable");
  assert.equal(summarizeBloodRequest(outcome, start).attention, "manual_review");
  assert.throws(() => recordFallbackOutcome(outcome, "contacted", "A second outcome"), /No open manual fallback/);
});

test("only the request owner can hand over, and only to an on-duty coordinator", () => {
  const roster = makeRoster();
  const acknowledged = acknowledgeBloodRequest(deliverPrimary(makeRequest()), "staff-a", roster.members);
  assert.throws(() => handoverBloodRequest(acknowledged, "staff-b", "staff-a", roster.members, "Shift change", start), /Only the owner/);
  assert.throws(() => handoverBloodRequest(acknowledged, "staff-a", "supervisor", roster.members, "Shift change", start), /on-duty coordinator/);
  const pending = handoverBloodRequest(acknowledged, "staff-a", "staff-b", roster.members, "Shift change", start);
  assert.equal(pending.pendingHandover.toId, "staff-b");
  assert.throws(() => handoverBloodRequest(pending, "staff-a", "staff-b", roster.members, "Another handover", start), /already pending/);
});

test("handover acceptance transfers ownership only to the intended on-duty coordinator", () => {
  const roster = makeRoster();
  const acknowledged = acknowledgeBloodRequest(deliverPrimary(makeRequest()), "staff-a", roster.members);
  const pending = handoverBloodRequest(acknowledged, "staff-a", "staff-b", roster.members, "Shift change", start);
  assert.throws(() => acceptBloodHandover(pending, "staff-a", roster.members, start), /intended recipient/);
  const accepted = acceptBloodHandover(pending, "staff-b", roster.members, "2026-01-01T09:01:00.000Z");
  assert.equal(accepted.ownerId, "staff-b");
  assert.equal(accepted.pendingHandover, null);
  assert.throws(() => markArrangementsReady(accepted, "staff-a"), /Only the owner/);
  assert.equal(markArrangementsReady(accepted, "staff-b").status, "arrangements_ready");
});

test("expired handover retains the current owner and requires manual review", () => {
  const roster = makeRoster();
  const acknowledged = acknowledgeBloodRequest(deliverPrimary(makeRequest()), "staff-a", roster.members);
  const pending = handoverBloodRequest(acknowledged, "staff-a", "staff-b", roster.members, "Shift change", start);
  assert.throws(() => acceptBloodHandover(pending, "staff-b", roster.members, "2026-01-01T09:04:00.000Z"), /expired/);
  assert.throws(() => expireBloodHandover(pending, "2026-01-01T09:03:59.999Z"), /not due/);
  assert.throws(() => cancelBloodHandover(pending, "staff-a", "2026-01-01T09:04:00.000Z"), /Expire overdue handover/);
  const expired = expireBloodHandover(pending, "2026-01-01T09:04:00.000Z");
  assert.equal(expired.ownerId, "staff-a");
  assert.equal(expired.pendingHandover, null);
  assert.equal(expired.handoverReviewRequired, true);
  assert.equal(summarizeBloodRequest(expired, "2026-01-01T09:04:00.000Z").attention, "handover_expired");
  assert.throws(() => markArrangementsReady(expired, "staff-a"), /Review the expired handover/);
  assert.throws(() => handoverBloodRequest(expired, "staff-a", "staff-b", roster.members, "Another shift change", "2026-01-01T09:05:00.000Z"), /Review the expired handover/);
  assert.throws(() => resolveBloodHandoverReview(expired, "staff-b", roster.members, "Reviewed", "2026-01-01T09:05:00.000Z"), /on-duty request owner/);
  const offDuty = roster.members.map(person => person.id === "staff-a" ? { ...person, availability: "unavailable" } : person);
  assert.throws(() => resolveBloodHandoverReview(expired, "staff-a", offDuty, "Reviewed", "2026-01-01T09:05:00.000Z"), /on-duty request owner/);
  const reviewed = resolveBloodHandoverReview(expired, "staff-a", roster.members, "Confirmed current coverage and retained ownership", "2026-01-01T09:05:00.000Z");
  assert.equal(reviewed.handoverReviewRequired, false);
  assert.equal(reviewed.handoverReviewedBy, "staff-a");
  assert.equal(reviewed.handoverReviewNote, "Confirmed current coverage and retained ownership");
  assert.equal(summarizeBloodRequest(reviewed, "2026-01-01T09:05:00.000Z").attention, "none");
});

test("handover can be cancelled by the current owner", () => {
  const roster = makeRoster();
  const acknowledged = acknowledgeBloodRequest(deliverPrimary(makeRequest()), "staff-a", roster.members);
  const pending = handoverBloodRequest(acknowledged, "staff-a", "staff-b", roster.members, "Shift change", start);
  assert.throws(() => cancelBloodHandover(pending, "staff-b", start), /Only the owner/);
  const cancelled = cancelBloodHandover(pending, "staff-a", start);
  assert.equal(cancelled.pendingHandover, null);
  assert.equal(cancelled.ownerId, "staff-a");
});

test("arrangements and closure require the current owner and ordered transitions", () => {
  const roster = makeRoster();
  const acknowledged = acknowledgeBloodRequest(deliverPrimary(makeRequest()), "staff-a", roster.members);
  assert.throws(() => markArrangementsReady(acknowledged, "staff-b"), /Only the owner/);
  const ready = markArrangementsReady(acknowledged, "staff-a");
  assert.equal(ready.status, "arrangements_ready");
  assert.throws(() => markArrangementsReady(ready, "staff-a"), /acknowledged first/);
  assert.equal(closeBloodRequest(ready, "staff-a").status, "closed");
  assert.throws(() => closeBloodRequest(acknowledged, "staff-a"), /Arrangements must be recorded/);
});

test("cancellation is terminal and preserves the original request", () => {
  const request = makeRequest();
  const cancelled = cancelBloodRequest(request);
  assert.equal(request.status, "submitted");
  assert.equal(cancelled.status, "cancelled");
  assert.equal(summarizeBloodRequest(cancelled, start).attention, "none");
  assert.throws(() => cancelBloodRequest(cancelled), /already closed/);
  assert.throws(() => recordBloodDelivery(cancelled, "staff-a", "sent"), /closed/);
});

test("request upsert replaces by ID without mutating earlier queue snapshots", () => {
  const first = makeRequest("blood-1");
  const second = makeRequest("blood-2");
  const initial = upsertBloodRequest(upsertBloodRequest([], first), second);
  const cancelled = cancelBloodRequest(first);
  const updated = upsertBloodRequest(initial, cancelled);
  assert.equal(initial[0].status, "submitted");
  assert.equal(updated[0].status, "cancelled");
  assert.deepEqual(listBloodQueue(updated, start).map(item => item.id), ["blood-2"]);
  assert.equal(listBloodQueue(updated, start, true).length, 2);
  assert.throws(() => upsertBloodRequest([], { id: "not-simulated" }), /simulated blood request/);
});

test("queue prioritizes manual review and reports terminal and active counts", () => {
  const normal = makeRequest("normal");
  const backupDue = makeRequest("backup-due");
  const escalated = escalateBloodRequest(makeRequest("manual-review"), backupAt);
  const requests = [normal, backupDue, escalated];
  const queue = listBloodQueue(requests, manualReviewAt);
  assert.deepEqual(queue.map(item => item.id), ["manual-review", "backup-due", "normal"]);
  const counts = summarizeBloodQueue([...requests, cancelBloodRequest(makeRequest("cancelled"))], manualReviewAt);
  assert.equal(counts.total, 4);
  assert.equal(counts.active, 3);
  assert.equal(counts.attention, 3);
  assert.equal(counts.cancelled, 1);
  assert.equal(counts.submitted, 3);
});

test("malformed and non-simulated requests are rejected at queue boundaries", () => {
  const request = makeRequest();
  assert.throws(() => upsertBloodRequest([], { ...request, isSimulated: false }), /simulated blood request/);
  assert.throws(() => listBloodQueue([{ ...request, status: "unknown" }], start), /simulated blood request/);
  assert.throws(() => summarizeBloodRequest(request, "invalid"), /Valid time/);
});
