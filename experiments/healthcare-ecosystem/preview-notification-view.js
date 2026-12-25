"use strict";

function listPreviewNotifications(records, { state = "all", recipient = null } = {}) {
  if (!Array.isArray(records)) throw new TypeError("Records required");
  if (!["all", "queued", "sent", "delivered", "failed", "cancelled"].includes(state)) throw new TypeError("Invalid state");
  if (recipient !== null && (typeof recipient !== "string" || !recipient.trim())) throw new TypeError("Invalid recipient");
  return records.filter(record => record.plan.isSimulated === true &&
    (state === "all" || record.deliveryState === state) &&
    (recipient === null || record.plan.recipientId === recipient))
    .map(record => ({
      key: record.plan.idempotencyKey,
      messageId: record.plan.messageId,
      recipientId: record.plan.recipientId,
      channel: record.plan.channel,
      priority: record.plan.priority,
      deliveryState: record.deliveryState,
      attempt: record.attempts
    }));
}

const api = { listPreviewNotifications };
if (typeof module === "object" && module.exports) module.exports = api;
else globalThis.RakshakPreviewNotificationView = api;
