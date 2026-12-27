"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { createMessage } = require("./message-contract");
const { planNotification } = require("./notification-plan");
const { queueNotification, recordProviderReceipt, queueRetry, getPendingNotifications, getDeliverySummary, cancelQueuedNotification, revokeChannelConsent } = require("./notification-queue");

test("queue exposes only pending attempts and summarizes delivery", () => {
  const at = "2026-01-01T00:00:00.000Z";
  const message = createMessage({ id: "blood:primary", type: "blood.request", recipientId: "staff-a", createdAt: at });
  const plan = planNotification(message, "push", { push: true });
  let records = queueNotification([], plan).records;
  assert.equal(getPendingNotifications(records)[0].attempt, 1);
  assert.deepEqual(getDeliverySummary(records), { queued: 1, sent: 0, delivered: 0, failed: 0, cancelled: 0 });
  records = recordProviderReceipt(records, plan.idempotencyKey, { id: "failure", state: "failed", at, attempt: 1 }).records;
  assert.equal(getPendingNotifications(records).length, 0);
  records = queueRetry(records, plan.idempotencyKey);
  assert.equal(getPendingNotifications(records)[0].attempt, 2);
  assert.equal(queueNotification(records, plan).duplicate, true);
  records = recordProviderReceipt(records, plan.idempotencyKey, { id: "sent", state: "sent", at, attempt: 2 }).records;
  records = recordProviderReceipt(records, plan.idempotencyKey, { id: "delivered", state: "delivered", at, attempt: 2 }).records;
  assert.deepEqual(getDeliverySummary(records), { queued: 0, sent: 0, delivered: 1, failed: 0, cancelled: 0 });
  assert.equal(getPendingNotifications(records).length, 0);
});

test("queue exposes channel consent revocation", () => {
  const at = "2026-01-01T00:00:00.000Z";
  const message = createMessage({ id: "revoke-queue", type: "blood.request", recipientId: "staff-a", createdAt: at });
  const plan = planNotification(message, "push", { push: true });
  const records = queueNotification([], plan).records;
  const result = revokeChannelConsent(records, "staff-a", "push", "2026-01-01T00:01:00.000Z");
  assert.equal(result.cancelled, 1);
  assert.equal(getPendingNotifications(result.records).length, 0);
  assert.equal(getDeliverySummary(result.records).cancelled, 1);
  assert.throws(() => queueRetry(result.records, plan.idempotencyKey), /Consent revoked/);
});

test("cancelled notifications cannot be sent or retried", () => {
  const at = "2026-01-01T00:00:00.000Z";
  const message = createMessage({ id: "cancel", type: "blood.request", recipientId: "staff-a", createdAt: at });
  const plan = planNotification(message, "push", { push: true });
  const records = cancelQueuedNotification(queueNotification([], plan).records, plan.idempotencyKey);
  assert.equal(getPendingNotifications(records).length, 0);
  assert.equal(getDeliverySummary(records).cancelled, 1);
  assert.throws(() => queueRetry(records, plan.idempotencyKey));
  assert.throws(() => recordProviderReceipt(records, plan.idempotencyKey, { id: "late", state: "sent", at, attempt: 1 }));
});
