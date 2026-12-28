(function exposeNotificationQueue(root, factory) {
  const tracking = typeof module === "object" && module.exports
    ? require("./notification-tracking") : root.RakshakNotificationTracking;
  const api = factory(tracking);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RakshakNotificationQueue = api;
}(typeof globalThis === "object" ? globalThis : this, tracking => {
"use strict";

const { registerPlan, applyReceipt, retryNotification, cancelNotification } = tracking;

function queueNotification(records, plan) {
  return registerPlan(records, plan);
}

function recordProviderReceipt(records, key, receipt) {
  return applyReceipt(records, key, receipt);
}

function queueRetry(records, key) {
  return retryNotification(records, key);
}

function cancelQueuedNotification(records, key) {
  return cancelNotification(records, key);
}

function getPendingNotifications(records) {
  if (!Array.isArray(records)) throw new TypeError("Records required");
  return records.filter(record => record.deliveryState === "queued").map(record => ({
    ...record.plan,
    attempt: record.attempts
  }));
}

function getDeliverySummary(records) {
  if (!Array.isArray(records)) throw new TypeError("Records required");
  const summary = { queued: 0, sent: 0, delivered: 0, failed: 0, cancelled: 0 };
  for (const record of records) {
    if (!Object.prototype.hasOwnProperty.call(summary, record.deliveryState)) throw new Error("Invalid delivery state");
    summary[record.deliveryState]++;
  }
  return summary;
}

return { cancelQueuedNotification, queueNotification, recordProviderReceipt, queueRetry, getPendingNotifications, getDeliverySummary };
}));
