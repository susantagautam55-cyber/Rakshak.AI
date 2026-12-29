import test from "node:test";
import assert from "node:assert/strict";
import { notificationOutcome } from "../src/notifications/outcome.js";

test("a planned attempt can record a delivery outcome", () => {
  assert.equal(notificationOutcome("planned", "sent"), "sent");
  assert.equal(notificationOutcome("planned", "failed"), "failed");
});

test("terminal attempts cannot be overwritten", () => {
  for (const current of ["sent", "failed", "unknown"]) {
    assert.throws(() => notificationOutcome(current, "sent"), /INVALID_NOTIFICATION_STATE/);
  }
});

test("unsupported outcomes are rejected", () => {
  for (const outcome of ["acknowledged", "planned", null]) {
    assert.throws(() => notificationOutcome("planned", outcome), /INVALID_NOTIFICATION_OUTCOME/);
  }
});
