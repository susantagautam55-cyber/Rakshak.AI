"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { createMessage } = require("./message-contract");
const { planCoordinatorResponse } = require("./coordinator-response-plan");

const created = "2026-01-01T00:00:00.000Z";
const before = "2026-01-01T00:03:59.999Z";
const due = "2026-01-01T00:04:00.000Z";
const later = "2026-01-01T00:08:00.000Z";

function initial() {
  return createMessage({ id: "synthetic-blood", type: "blood.request", recipientId: "synthetic-staff", createdAt: created });
}

test("urgent blood request waits four minutes before requesting backup", () => {
  const message = initial();
  assert.equal(planCoordinatorResponse(message, "check", before).action, "none");
  const result = planCoordinatorResponse(message, "check", due);
  assert.equal(result.action, "request_backup");
  assert.equal(result.message.responseState, "escalated");
  assert.equal(message.responseState, "pending");
  assert.equal(planCoordinatorResponse(result.message, "check", due).action, "none");
});

test("acknowledgement stops escalation and repeated acknowledgement is a no-op", () => {
  const escalated = planCoordinatorResponse(initial(), "check", due).message;
  const acknowledged = planCoordinatorResponse(escalated, "acknowledge", later, due);
  assert.equal(acknowledged.message.responseState, "acknowledged");
  assert.equal(planCoordinatorResponse(acknowledged.message, "check", later, due).action, "none");
  assert.equal(planCoordinatorResponse(acknowledged.message, "acknowledge", later).duplicate, true);
});

test("backup timeout requests manual review without dispatching anything", () => {
  const escalated = planCoordinatorResponse(initial(), "check", due).message;
  assert.equal(planCoordinatorResponse(escalated, "check", "2026-01-01T00:07:59.999Z", due).action, "none");
  const result = planCoordinatorResponse(escalated, "check", later, due);
  assert.equal(result.action, "request_manual_review");
  assert.equal(result.message.responseState, "escalated");
});

test("invalid inputs are rejected", () => {
  assert.throws(() => planCoordinatorResponse({ ...initial(), isSimulated: false }, "check", due));
  assert.throws(() => planCoordinatorResponse(initial(), "dispatch", due));
  assert.throws(() => planCoordinatorResponse(initial(), "check", "invalid"));
  assert.throws(() => planCoordinatorResponse(initial(), "check", before, due));
});
