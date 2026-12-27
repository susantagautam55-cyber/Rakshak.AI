"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { createMessage, getEscalationStage, getMessagePolicy } = require("./message-contract");
const { planNotification, selectNotificationPlans } = require("./notification-plan");

const start = "2026-01-01T00:00:00.000Z";
const message = () => createMessage({ id: "request:primary", type: "blood.request", recipientId: "staff-a", createdAt: start });

test("blood escalation uses the urgent policy", () => {
  const m = message();
  assert.equal(getMessagePolicy(m.type).priority, "urgent");
  assert.equal(getEscalationStage(m, "2026-01-01T00:03:59.999Z"), "waiting_primary");
  assert.equal(getEscalationStage(m, "2026-01-01T00:04:00.000Z"), "alert_backup");
  assert.equal(getEscalationStage(m, "2026-01-01T00:08:00.000Z", "2026-01-01T00:04:00.000Z"), "manual_review");
  assert.equal(getEscalationStage({ ...m, responseState: "acknowledged" }, start), "none");
  assert.throws(() => getEscalationStage(m, "invalid"));
});

test("channel consent must be an explicit own boolean value", () => {
  const m = message();
  const inherited = Object.create({ push: true });
  assert.throws(() => planNotification(m, "push", inherited), /Plain channel consent/);
  assert.throws(() => planNotification(m, "push", { push: "true" }), /explicit booleans/);
  assert.throws(() => planNotification(m, "push", { push: true, unknown: false }), /Unknown consent channel/);

  const symbolic = { push: true };
  symbolic[Symbol("extra")] = true;
  assert.throws(() => planNotification(m, "push", symbolic), /Unknown consent channel/);

  const accessor = {};
  Object.defineProperty(accessor, "push", { enumerable: true, get: () => true });
  assert.throws(() => planNotification(m, "push", accessor), /explicit booleans/);
  assert.throws(() => planNotification(m, "push", { push: false }), /Channel consent required/);
  assert.equal(planNotification(m, "push", { push: true }).channel, "push");
});

test("notification plans require channel consent and do not contain clinical details", () => {
  const m = message();
  assert.throws(() => planNotification(m, "voice", {}));
  assert.throws(() => planNotification(m, "unknown", { unknown: true }));
  assert.throws(() => selectNotificationPlans(m, ["push", "push"], { push: true }));
  const plan = planNotification(m, "push", { push: true });
  assert.equal(plan.priority, "urgent");
  assert.equal(plan.isSimulated, true);
  assert.deepEqual(Object.keys(plan).sort(), ["messageId", "recipientId", "channel", "priority", "idempotencyKey", "template", "isSimulated"].sort());
  assert.equal(plan.idempotencyKey, planNotification(m, "push", { push: true }).idempotencyKey);
  assert.notEqual(plan.idempotencyKey, planNotification({ ...m, recipientId: "staff-b" }, "push", { push: true }).idempotencyKey);
  assert.throws(() => planNotification({ ...m, deliveryState: "sent" }, "push", { push: true }));
});
