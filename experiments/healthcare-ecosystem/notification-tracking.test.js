"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { createMessage } = require("./message-contract");
const { planNotification } = require("./notification-plan");
const { registerPlan, applyReceipt, retryNotification, revokeNotificationConsent } = require("./notification-tracking");

const at = "2026-01-01T00:00:00.000Z";
const makePlan = (id = "request:primary", recipientId = "staff-a", channel = "push") => planNotification(createMessage({
  id, type: "blood.request", recipientId, createdAt: at
}), channel, { [channel]: true });

test("registration is idempotent and rejects conflicting keys", () => {
  const plan = makePlan();
  const first = registerPlan([], plan);
  assert.equal(first.duplicate, false);
  const second = registerPlan(first.records, plan);
  assert.equal(second.duplicate, true);
  assert.equal(second.records.length, 1);
  assert.throws(() => registerPlan(first.records, { ...plan, priority: "routine" }));
});

test("receipts are idempotent and cannot skip delivery states", () => {
  const plan = makePlan();
  const { records } = registerPlan([], plan);
  const key = plan.idempotencyKey;
  const sent = { id: "receipt-a", state: "sent", at, attempt: 1 };
  assert.throws(() => applyReceipt(records, key, { ...sent, state: "delivered" }));
  const result = applyReceipt(records, key, sent);
  assert.equal(records[0].deliveryState, "queued");
  assert.equal(result.records[0].deliveryState, "sent");
  assert.equal(applyReceipt(result.records, key, sent).duplicate, true);
  assert.throws(() => applyReceipt(result.records, key, { ...sent, state: "failed" }));
  const delivered = applyReceipt(result.records, key, { id: "receipt-b", state: "delivered", at, attempt: 1 });
  assert.equal(delivered.records[0].deliveryState, "delivered");
  assert.throws(() => retryNotification(delivered.records, key));
});

test("registration rejects extra, inherited and accessor plan fields", () => {
  const plan = makePlan();
  assert.throws(() => registerPlan([], { ...plan, patientDetails: "not allowed" }), /Unexpected notification plan fields/);

  const inherited = Object.assign(Object.create({ clinicalNote: "not allowed" }), plan);
  assert.throws(() => registerPlan([], inherited), /Plain notification plan required/);

  const symbolic = { ...plan };
  symbolic[Symbol("extra")] = "not allowed";
  assert.throws(() => registerPlan([], symbolic), /Unexpected notification plan fields/);

  const accessor = { ...plan };
  Object.defineProperty(accessor, "recipientId", { enumerable: true, get: () => "staff-a" });
  assert.throws(() => registerPlan([], accessor), /plain values/);
});

test("retry rejects stale receipts and stops at three attempts", () => {
  const plan = makePlan();
  const key = plan.idempotencyKey;
  let records = registerPlan([], plan).records;
  for (let attempt = 1; attempt <= 3; attempt++) {
    records = applyReceipt(records, key, { id: "failure-" + attempt, state: "failed", at, attempt }).records;
    if (attempt < 3) {
      records = retryNotification(records, key);
      assert.throws(() => applyReceipt(records, key, { id: "late-" + attempt, state: "sent", at, attempt }));
    }
  }
  assert.throws(() => retryNotification(records, key));
});

test("consent revocation cancels unsent work and blocks later retries", () => {
  const queuedPlan = makePlan("queued-revocation");
  const queued = registerPlan([], queuedPlan).records;
  const revokedQueued = revokeNotificationConsent(queued, "staff-a", "push", at);
  assert.equal(revokedQueued.cancelled, 1);
  assert.equal(revokedQueued.records[0].deliveryState, "cancelled");
  assert.equal(revokedQueued.records[0].consentRevoked, true);
  assert.equal(revokedQueued.records[0].consentRevokedAt, at);
  assert.throws(() => retryNotification(revokedQueued.records, queuedPlan.idempotencyKey), /Consent revoked/);
  assert.throws(() => applyReceipt(revokedQueued.records, queuedPlan.idempotencyKey, {
    id: "late-queued", state: "sent", at, attempt: 1
  }), /Cancelled notification/);

  const failedPlan = makePlan("failed-revocation");
  const failed = applyReceipt(registerPlan([], failedPlan).records, failedPlan.idempotencyKey, {
    id: "failed-before-revoke", state: "failed", at, attempt: 1
  }).records;
  const revokedFailed = revokeNotificationConsent(failed, "staff-a", "push", at);
  assert.equal(revokedFailed.cancelled, 1);
  assert.equal(revokedFailed.records[0].deliveryState, "cancelled");

  const repeated = revokeNotificationConsent(revokedQueued.records, "staff-a", "push", "2026-01-01T00:05:00.000Z");
  assert.equal(repeated.cancelled, 0);
  assert.equal(repeated.alreadyCancelled, 1);
  assert.equal(repeated.records[0].consentRevokedAt, at);
});

test("revocation preserves in-flight delivery receipts but blocks a new retry", () => {
  const plan = makePlan("in-flight-revocation");
  let records = registerPlan([], plan).records;
  records = applyReceipt(records, plan.idempotencyKey, {
    id: "sent-before-revoke", state: "sent", at, attempt: 1
  }).records;
  const revoked = revokeNotificationConsent(records, "staff-a", "push", "2026-01-01T00:01:00.000Z");
  assert.equal(revoked.cancelled, 0);
  assert.equal(revoked.inFlight, 1);
  assert.equal(revoked.records[0].deliveryState, "sent");
  assert.equal(revoked.records[0].consentRevoked, true);

  const delivered = applyReceipt(revoked.records, plan.idempotencyKey, {
    id: "delivered-after-revoke", state: "delivered", at: "2026-01-01T00:02:00.000Z", attempt: 1
  });
  assert.equal(delivered.records[0].deliveryState, "delivered");
  assert.equal(delivered.records[0].consentRevoked, true);
  assert.throws(() => retryNotification(delivered.records, plan.idempotencyKey));

  const failedPlan = makePlan("in-flight-failure");
  let failedRecords = registerPlan([], failedPlan).records;
  failedRecords = applyReceipt(failedRecords, failedPlan.idempotencyKey, {
    id: "sent-failure-before-revoke", state: "sent", at, attempt: 1
  }).records;
  failedRecords = revokeNotificationConsent(failedRecords, "staff-a", "push", "2026-01-01T00:01:00.000Z").records;
  failedRecords = applyReceipt(failedRecords, failedPlan.idempotencyKey, {
    id: "failure-after-revoke", state: "failed", at: "2026-01-01T00:02:00.000Z", attempt: 1
  }).records;
  assert.equal(failedRecords[0].deliveryState, "failed");
  assert.throws(() => retryNotification(failedRecords, failedPlan.idempotencyKey), /Consent revoked/);
});

test("receipt IDs are unique across notifications and receipt fields are strict", () => {
  const first = makePlan("receipt-first");
  const second = makePlan("receipt-second");
  let records = registerPlan(registerPlan([], first).records, second).records;
  const receipt = { id: "provider-receipt-1", state: "sent", at, attempt: 1 };

  assert.throws(() => applyReceipt(records, first.idempotencyKey, { ...receipt, extra: true }), /Unexpected provider receipt fields/);
  assert.throws(() => applyReceipt(records, first.idempotencyKey, { id: receipt.id, state: "sent", at }), /Unexpected provider receipt fields/);

  const inherited = Object.assign(Object.create({ attempt: 1 }), {
    id: receipt.id, state: receipt.state, at: receipt.at
  });
  assert.throws(() => applyReceipt(records, first.idempotencyKey, inherited), /Plain provider receipt/);

  const accessor = { ...receipt };
  Object.defineProperty(accessor, "id", { enumerable: true, get: () => receipt.id });
  assert.throws(() => applyReceipt(records, first.idempotencyKey, accessor), /plain values/);

  const symbolic = { ...receipt };
  symbolic[Symbol("extra")] = true;
  assert.throws(() => applyReceipt(records, first.idempotencyKey, symbolic), /Unexpected provider receipt fields/);

  records = applyReceipt(records, first.idempotencyKey, receipt).records;
  assert.throws(() => applyReceipt(records, second.idempotencyKey, receipt), /Receipt ID already used/);
});

test("registration rejects malformed or inconsistent plans", () => {
  const plan = makePlan();
  for (const change of [
    { messageId: "" },
    { recipientId: "other" },
    { channel: "unknown" },
    { template: "unknown" },
    { priority: "routine" },
    { idempotencyKey: "different" },
    { isSimulated: false }
  ]) {
    assert.throws(() => registerPlan([], { ...plan, ...change }));
  }
});
