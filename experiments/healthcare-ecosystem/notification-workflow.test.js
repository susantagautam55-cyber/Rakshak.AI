"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {
  createMessage,
  getEscalationStage,
  updateResponse
} = require("./message-contract");
const { selectNotificationPlans } = require("./notification-plan");
const {
  queueNotification,
  recordProviderReceipt,
  queueRetry,
  getPendingNotifications,
  getDeliverySummary
} = require("./notification-queue");

const start = "2026-12-24T00:00:00.000Z";
const after = (milliseconds) => new Date(Date.parse(start) + milliseconds).toISOString();

function bloodRequest(recipientId = "staff-primary", id = "blood-request-001") {
  return createMessage({
    id,
    type: "blood.request",
    recipientId,
    createdAt: start
  });
}

test("blood request delivery uses consented channels and records provider receipts", () => {
  const message = bloodRequest();
  const plans = selectNotificationPlans(message, ["push"], { push: true });
  assert.equal(plans.length, 1);
  assert.equal(plans[0].priority, "urgent");
  assert.equal(plans[0].isSimulated, true);
  assert.deepEqual(
    Object.keys(plans[0]).sort(),
    ["messageId", "recipientId", "channel", "priority", "idempotencyKey", "template", "isSimulated"].sort()
  );

  let records = queueNotification([], plans[0]).records;
  assert.equal(getPendingNotifications(records)[0].attempt, 1);

  records = recordProviderReceipt(records, plans[0].idempotencyKey, {
    id: "provider-sent-001",
    state: "sent",
    at: after(1000),
    attempt: 1
  }).records;
  records = recordProviderReceipt(records, plans[0].idempotencyKey, {
    id: "provider-delivered-001",
    state: "delivered",
    at: after(2000),
    attempt: 1
  }).records;

  assert.deepEqual(getDeliverySummary(records), {
    queued: 0,
    sent: 0,
    delivered: 1,
    failed: 0,
    cancelled: 0
  });
  assert.equal(getPendingNotifications(records).length, 0);
});

test("urgent blood request escalation observes the four-minute primary response boundary", () => {
  const message = bloodRequest();
  assert.equal(getEscalationStage(message, after(239999)), "waiting_primary");
  assert.equal(getEscalationStage(message, after(240000)), "alert_backup");

  const escalated = updateResponse(message, "escalated");
  assert.equal(getEscalationStage(escalated, after(240000), after(240000)), "waiting_backup");
  assert.equal(getEscalationStage(escalated, after(479999), after(240000)), "waiting_backup");
  assert.equal(getEscalationStage(escalated, after(480000), after(240000)), "manual_review");

  const acknowledged = updateResponse(escalated, "acknowledged");
  assert.equal(getEscalationStage(acknowledged, after(480000), after(240000)), "none");
});

test("backup notification is separately addressed and remains synthetic", () => {
  const primary = bloodRequest();
  const backup = bloodRequest("staff-backup", "blood-request-001:backup");
  const plan = selectNotificationPlans(backup, ["push"], { push: true })[0];

  assert.equal(plan.recipientId, "staff-backup");
  assert.equal(plan.messageId, "blood-request-001:backup");
  assert.equal(plan.template, "blood.request");
  assert.equal(plan.isSimulated, true);
  assert.notEqual(plan.idempotencyKey, JSON.stringify([primary.id, primary.recipientId, "push"]));
  assert.throws(() => selectNotificationPlans(backup, ["push"], { push: false }), /consent/i);
});

test("failed delivery retries reject receipts from an earlier attempt", () => {
  const plan = selectNotificationPlans(bloodRequest(), ["push"], { push: true })[0];
  let records = queueNotification([], plan).records;

  records = recordProviderReceipt(records, plan.idempotencyKey, {
    id: "provider-failed-001",
    state: "failed",
    at: after(1000),
    attempt: 1
  }).records;
  records = queueRetry(records, plan.idempotencyKey);

  assert.equal(getPendingNotifications(records)[0].attempt, 2);
  assert.throws(() => recordProviderReceipt(records, plan.idempotencyKey, {
    id: "late-provider-sent-001",
    state: "sent",
    at: after(2000),
    attempt: 1
  }), /stale|unknown attempt/i);

  records = recordProviderReceipt(records, plan.idempotencyKey, {
    id: "provider-sent-002",
    state: "sent",
    at: after(3000),
    attempt: 2
  }).records;
  records = recordProviderReceipt(records, plan.idempotencyKey, {
    id: "provider-delivered-002",
    state: "delivered",
    at: after(4000),
    attempt: 2
  }).records;

  assert.equal(getDeliverySummary(records).delivered, 1);
});
