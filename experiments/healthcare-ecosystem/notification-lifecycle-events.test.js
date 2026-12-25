"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { createMessage } = require("./message-contract");
const { planNotification } = require("./notification-plan");
const { registerPlan } = require("./notification-tracking");
const { lifecycleEvent } = require("./notification-lifecycle-events");

const at = "2026-01-01T00:00:00.000Z";
function initial() {
  const plan = planNotification(createMessage({
    id: "synthetic-request", type: "blood.request", recipientId: "synthetic-staff", createdAt: at
  }), "push", { push: true });
  return registerPlan([], plan).records[0];
}

test("receipt events follow delivery transitions and use stable identities", () => {
  const record = initial();
  const receipt = { id: "receipt-1", state: "sent", attempt: 1, at };
  const first = lifecycleEvent(record, "receipt", receipt);
  const replay = lifecycleEvent(record, "receipt", receipt);
  assert.equal(first.event.eventId, replay.event.eventId);
  assert.equal(first.event.eventType, "healthcare.notification.sent");
  assert.equal(first.record.deliveryState, "sent");
  assert.equal(record.deliveryState, "queued");
  assert.equal(first.event.isSimulated, true);
  assert.equal(first.event.data.attempt, 1);
  assert.deepEqual(Object.keys(first.event.data).sort(),
    ["attempt", "channel", "deliveryState", "messageId", "priority", "recipientId", "template"]);
  const duplicate = lifecycleEvent(first.record, "receipt", receipt);
  assert.equal(duplicate.duplicate, true);
  assert.equal(duplicate.event, null);
  assert.throws(() => lifecycleEvent(first.record, "receipt", { ...receipt, state: "failed" }));
  const delivered = lifecycleEvent(first.record, "receipt", { ...receipt, id: "receipt-2", state: "delivered" });
  assert.notEqual(delivered.event.eventId, first.event.eventId);
  assert.throws(() => lifecycleEvent(delivered.record, "cancel", { at }));
});

test("failure, retry and cancellation produce distinct lifecycle events", () => {
  const failed = lifecycleEvent(initial(), "receipt", { id: "failure", state: "failed", attempt: 1, at });
  const retry = lifecycleEvent(failed.record, "retry", { at });
  assert.equal(retry.record.attempts, 2);
  assert.equal(retry.record.deliveryState, "queued");
  assert.equal(retry.event.eventType, "healthcare.notification.retried");
  assert.equal(retry.event.data.attempt, 2);
  const cancelled = lifecycleEvent(retry.record, "cancel", { at });
  assert.equal(cancelled.event.eventType, "healthcare.notification.cancelled");
  assert.equal(cancelled.record.deliveryState, "cancelled");
  assert.equal(lifecycleEvent(cancelled.record, "cancel", { at }).event, null);
  assert.throws(() => lifecycleEvent(cancelled.record, "retry", { at }));
  assert.throws(() => lifecycleEvent(retry.record, "receipt", { id: "late", state: "sent", attempt: 1, at }));
  assert.equal(new Set([failed.event.eventId, retry.event.eventId, cancelled.event.eventId]).size, 3);
});

test("invalid records and actions do not produce events", () => {
  const record = initial();
  assert.throws(() => lifecycleEvent({ ...record, plan: { ...record.plan, isSimulated: false } }, "cancel", { at }));
  assert.throws(() => lifecycleEvent(record, "cancel", { at: "invalid" }));
  assert.throws(() => lifecycleEvent(record, "unknown", { at }));
  assert.throws(() => lifecycleEvent(record, "retry", { at }));
  assert.throws(() => lifecycleEvent(record, "receipt", { id: "x", state: "delivered", attempt: 1, at }));
});
