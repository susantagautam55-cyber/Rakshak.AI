import test from "node:test";
import assert from "node:assert/strict";
import { planNotification } from "../src/notifications/plan.js";

const event = {
  eventId: "event-1",
  eventType: "healthcare.blood.request.submitted",
  schemaVersion: 1,
  aggregateId: "request-1",
  payload: { requestId: "request-1" }
};

test("submission plans an in-app review notification", () => {
  assert.deepEqual(planNotification(event, "staff-1"), {
    eventId: "event-1",
    requestId: "request-1",
    recipientPersonId: "staff-1",
    channel: "in_app",
    purpose: "review_request",
    status: "planned"
  });
});

test("status changes plan a requester update", () => {
  const update = { ...event, eventType: "healthcare.blood.request.acknowledged" };
  assert.equal(planNotification(update, "patient-1").purpose, "request_update");
});

test("invalid event envelopes are rejected", () => {
  for (const invalid of [null, { ...event, schemaVersion: 2 },
    { ...event, eventId: "" }, { ...event, aggregateId: "other" },
    { ...event, payload: null }]) {
    assert.throws(() => planNotification(invalid, "staff-1"), /INVALID_EVENT/);
  }
});

test("unknown events and external delivery channels are rejected", () => {
  assert.throws(() => planNotification({ ...event, eventType: "unknown" }, "staff-1"), /UNSUPPORTED_EVENT/);
  assert.throws(() => planNotification(event, "staff-1", "sms"), /UNSUPPORTED_CHANNEL/);
  assert.throws(() => planNotification(event, " "), /INVALID_RECIPIENT/);
});
