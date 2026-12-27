"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { createMessage } = require("./message-contract");
const { planNotification } = require("./notification-plan");
const { registerPlan, applyReceipt, retryNotification } = require("./notification-tracking");

const at = "2026-01-01T00:00:00.000Z";
const makePlan = () => planNotification(createMessage({
  id: "request:primary", type: "blood.request", recipientId: "staff-a", createdAt: at
}), "push", { push: true });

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
