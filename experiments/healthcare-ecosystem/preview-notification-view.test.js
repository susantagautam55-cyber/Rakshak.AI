"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { listPreviewNotifications } = require("./preview-notification-view");

function record(id, state, recipient, simulated = true) {
  return { plan: { idempotencyKey: id, messageId: id, recipientId: recipient, channel: "in_app", priority: "urgent", isSimulated: simulated }, deliveryState: state, attempts: 1 };
}

test("projects only simulated notifications and filters without changing records", () => {
  const records = [record("a", "queued", "primary"), record("b", "failed", "backup"), record("c", "queued", "primary", false)];
  const before = JSON.stringify(records);
  assert.equal(listPreviewNotifications(records).length, 2);
  assert.deepEqual(listPreviewNotifications(records, { state: "failed", recipient: "backup" }).map(x => x.key), ["b"]);
  assert.equal(listPreviewNotifications(records, { state: "delivered" }).length, 0);
  assert.equal(JSON.stringify(records), before);
});

test("rejects invalid filters", () => {
  assert.throws(() => listPreviewNotifications(null), TypeError);
  assert.throws(() => listPreviewNotifications([], { state: "unknown" }), TypeError);
  assert.throws(() => listPreviewNotifications([], { recipient: "" }), TypeError);
});
