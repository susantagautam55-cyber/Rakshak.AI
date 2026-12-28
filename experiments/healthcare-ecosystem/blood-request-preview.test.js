"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const blood = require("./blood-request-preview");

const start = "2026-01-01T09:00:00.000Z";
const fourMinutes = "2026-01-01T09:04:00.000Z";
const eightMinutes = "2026-01-01T09:08:00.000Z";
const primary = "demo-primary";
const backup = "demo-backup";
const roster = [
  { id: primary, role: "coordinator", availability: "on_duty" },
  { id: backup, role: "coordinator", availability: "on_duty" }
];

function createRequest(id = "demo-request-1") {
  return blood.createBloodRequest({
    id,
    coordinatorId: primary,
    backupId: backup,
    createdAt: start
  });
}

function delivered(request, recipientId) {
  const sent = blood.recordBloodDelivery(request, recipientId, "sent");
  return blood.recordBloodDelivery(sent, recipientId, "delivered");
}

test("new requests require two distinct on-duty coordinators", () => {
  assert.deepEqual(blood.selectDutyCoordinators(roster), {
    coordinatorId: primary,
    backupId: backup
  });
  assert.throws(() => blood.selectDutyCoordinators([roster[0]]));
  assert.throws(() => blood.selectDutyCoordinators([
    roster[0],
    { ...roster[1], id: primary }
  ]));
  assert.throws(() => blood.createBloodRequest({
    id: "duplicate-coordinator",
    coordinatorId: primary,
    backupId: primary,
    createdAt: start
  }));
});

test("delivery does not acknowledge a request; an on-duty coordinator must acknowledge", () => {
  const request = createRequest();
  assert.throws(() => blood.acknowledgeBloodRequest(request, primary, roster));
  const withDelivery = delivered(request, primary);
  assert.equal(withDelivery.message.deliveryState, "delivered");
  const acknowledged = blood.acknowledgeBloodRequest(withDelivery, primary, roster);
  assert.equal(acknowledged.status, "acknowledged");
  assert.equal(acknowledged.ownerId, primary);
  assert.equal(acknowledged.message.responseState, "acknowledged");
  assert.throws(() => blood.acknowledgeBloodRequest(acknowledged, primary, roster));
  assert.throws(() => blood.acknowledgeBloodRequest(withDelivery, "unknown", roster));
});

test("primary escalation is due at four minutes and creates one backup alert", () => {
  const request = createRequest();
  assert.throws(() => blood.escalateBloodRequest(request, "2026-01-01T09:03:59.999Z"));
  const escalated = blood.escalateBloodRequest(request, fourMinutes);
  assert.equal(escalated.backupMessage.recipientId, backup);
  assert.equal(escalated.message.responseState, "escalated");
  assert.equal(escalated.backupMessage.deliveryState, "queued");
  assert.throws(() => blood.escalateBloodRequest(escalated, eightMinutes));
  const backupDelivered = delivered(escalated, backup);
  const acknowledged = blood.acknowledgeBloodRequest(backupDelivered, backup, roster);
  assert.equal(acknowledged.ownerId, backup);
});

test("backup non-response becomes manual review after the second interval", () => {
  const escalated = blood.escalateBloodRequest(createRequest(), fourMinutes);
  assert.equal(blood.summarizeBloodRequest(escalated, "2026-01-01T09:07:59.999Z").attention, "none");
  const flagged = blood.markUnattendedBloodRequest(escalated, eightMinutes);
  assert.equal(flagged.unattendedAt, eightMinutes);
  assert.equal(blood.summarizeBloodRequest(flagged, eightMinutes).attention, "manual_review");
  assert.throws(() => blood.markUnattendedBloodRequest(flagged, "2026-01-01T09:12:00.000Z"));
});

test("manual fallback records contact outcome without changing request acknowledgment", () => {
  let request = createRequest();
  request = blood.recordManualFallback(request, "Use the partner's existing manual contact route.");
  assert.equal(blood.summarizeBloodRequest(request, start).attention, "manual_contact_pending");
  request = blood.recordFallbackOutcome(request, "unreachable", "No response on the manual route.");
  assert.equal(request.status, "submitted");
  assert.equal(blood.summarizeBloodRequest(request, fourMinutes).attention, "manual_review");
  assert.throws(() => blood.recordFallbackOutcome(request, "contacted", "Second outcome."));
});

test("handover transfers ownership only after the intended on-duty recipient accepts", () => {
  const acknowledged = blood.acknowledgeBloodRequest(delivered(createRequest(), primary), primary, roster);
  const pending = blood.handoverBloodRequest(
    acknowledged, primary, backup, roster, "Shift change", fourMinutes
  );
  assert.equal(pending.ownerId, primary);
  assert.equal(pending.pendingHandover.toId, backup);
  assert.throws(() => blood.acceptBloodHandover(pending, primary, roster, fourMinutes));
  assert.throws(() => blood.acceptBloodHandover(pending, backup, roster, eightMinutes));
  const accepted = blood.acceptBloodHandover(pending, backup, roster, "2026-01-01T09:05:00.000Z");
  assert.equal(accepted.ownerId, backup);
  assert.equal(accepted.pendingHandover, null);
  assert.throws(() => blood.markArrangementsReady(accepted, primary));
  assert.equal(blood.markArrangementsReady(accepted, backup).status, "arrangements_ready");
});

test("expired handover keeps the original owner until manual review", () => {
  const acknowledged = blood.acknowledgeBloodRequest(delivered(createRequest(), primary), primary, roster);
  const pending = blood.handoverBloodRequest(
    acknowledged, primary, backup, roster, "Shift change", fourMinutes
  );
  assert.equal(blood.summarizeBloodRequest(pending, "2026-01-01T09:07:59.999Z").attention, "none");
  assert.equal(blood.summarizeBloodRequest(pending, "2026-01-01T09:08:00.000Z").attention, "handover_expired");
  const expired = blood.expireBloodHandover(pending, "2026-01-01T09:08:00.000Z");
  assert.equal(expired.ownerId, primary);
  assert.equal(expired.pendingHandover, null);
  assert.throws(() => blood.expireBloodHandover(expired, "2026-01-01T09:12:00.000Z"));
});

test("cancellation is terminal and cannot be mistaken for closure", () => {
  const cancelled = blood.cancelBloodRequest(createRequest());
  assert.equal(cancelled.status, "cancelled");
  assert.throws(() => blood.cancelBloodRequest(cancelled));
  const ready = blood.markArrangementsReady(
    blood.acknowledgeBloodRequest(delivered(createRequest("demo-request-2"), primary), primary, roster),
    primary
  );
  const closed = blood.closeBloodRequest(ready, primary);
  assert.equal(closed.status, "closed");
  assert.throws(() => blood.closeBloodRequest(closed, primary));
});
