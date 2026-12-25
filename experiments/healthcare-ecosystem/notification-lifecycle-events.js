"use strict";

const { createHash } = require("node:crypto");
const { applyReceipt, retryNotification, cancelNotification } = require("./notification-tracking");

function lifecycleEvent(record, action, details = {}) {
  if (!record || !record.plan || record.plan.isSimulated !== true) {
    throw new TypeError("Simulated notification record required");
  }
  const key = record.plan.idempotencyKey;
  if (typeof key !== "string" || !key) throw new TypeError("Notification key required");
  if (!details || typeof details.at !== "string" || !Number.isFinite(Date.parse(details.at))) {
    throw new TypeError("Valid event timestamp required");
  }
  const at = new Date(details.at).toISOString();
  let updated;
  let identity;
  let type;

  if (action === "receipt") {
    const receipt = { id: details.id, state: details.state, attempt: details.attempt, at };
    const result = applyReceipt([record], key, receipt);
    if (result.duplicate) return { duplicate: true, record, event: null };
    updated = result.records[0];
    identity = receipt.id;
    type = "healthcare.notification." + receipt.state;
  } else if (action === "retry") {
    updated = retryNotification([record], key)[0];
    identity = String(updated.attempts);
    type = "healthcare.notification.retried";
  } else if (action === "cancel") {
    if (record.deliveryState === "cancelled") return { duplicate: true, record, event: null };
    updated = cancelNotification([record], key)[0];
    identity = String(record.attempts);
    type = "healthcare.notification.cancelled";
  } else {
    throw new TypeError("Unknown lifecycle action");
  }

  const eventId = createHash("sha256").update(JSON.stringify([key, type, identity])).digest("hex");
  return {
    duplicate: false,
    record: updated,
    event: {
      schemaVersion: 1,
      eventId,
      eventType: type,
      occurredAt: at,
      isSimulated: true,
      data: {
        messageId: record.plan.messageId,
        recipientId: record.plan.recipientId,
        channel: record.plan.channel,
        priority: record.plan.priority,
        template: record.plan.template,
        attempt: updated.attempts,
        deliveryState: updated.deliveryState
      }
    }
  };
}

module.exports = { lifecycleEvent };
