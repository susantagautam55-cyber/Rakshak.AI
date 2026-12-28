(function exposeNotificationTracking(root, factory) {
  const messages = typeof module === "object" && module.exports
    ? require("./message-contract") : root.RakshakMessageContract;
  const api = factory(messages);
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RakshakNotificationTracking = api;
}(typeof globalThis === "object" ? globalThis : this, messages => {
"use strict";

const { updateDelivery, retryDelivery, getMessagePolicy } = messages;

function registerPlan(records, plan) {
  if (!Array.isArray(records) || !plan || plan.isSimulated !== true || typeof plan.idempotencyKey !== "string" || !plan.idempotencyKey) throw new TypeError("Simulated plan required");
  for (const field of ["messageId", "recipientId", "channel", "template", "priority"]) {
    if (typeof plan[field] !== "string" || !plan[field].trim()) throw new TypeError("Invalid notification plan");
  }
  if (!["in_app", "push", "sms", "voice"].includes(plan.channel)) throw new TypeError("Invalid notification channel");
  if (plan.priority !== getMessagePolicy(plan.template).priority) throw new Error("Invalid notification priority");
  if (plan.idempotencyKey !== JSON.stringify([plan.messageId, plan.recipientId, plan.channel])) throw new Error("Invalid notification key");
  const existing = records.find(record => record.plan.idempotencyKey === plan.idempotencyKey);
  if (existing) {
    if (existing.plan.messageId !== plan.messageId || existing.plan.recipientId !== plan.recipientId || existing.plan.channel !== plan.channel || existing.plan.template !== plan.template || existing.plan.priority !== plan.priority) throw new Error("Conflicting notification key");
    return { records, duplicate: true };
  }
  const record = { plan: { ...plan }, deliveryState: "queued", attempts: 1, receipts: [] };
  return { records: [...records, record], duplicate: false };
}

function applyReceipt(records, key, receipt) {
  if (!Array.isArray(records) || !receipt || typeof receipt.id !== "string" || !receipt.id.trim()) throw new TypeError("Receipt ID required");
  if (!["sent", "delivered", "failed"].includes(receipt.state)) throw new TypeError("Invalid receipt state");
  if (typeof receipt.at !== "string" || !Number.isFinite(Date.parse(receipt.at))) throw new TypeError("Receipt time required");
  const index = records.findIndex(record => record.plan.idempotencyKey === key);
  if (index < 0) throw new Error("Unknown notification");
  const record = records[index];
  const prior = record.receipts.find(item => item.id === receipt.id);
  if (prior) {
    if (prior.state !== receipt.state || prior.at !== receipt.at || prior.attempt !== receipt.attempt) throw new Error("Conflicting receipt");
    return { records, duplicate: true };
  }
  if (receipt.attempt !== record.attempts) throw new Error("Stale or unknown attempt");
  const last = record.receipts[record.receipts.length - 1];
  if (last && Date.parse(receipt.at) < Date.parse(last.at)) throw new Error("Receipt time moved backwards");
  const updated = updateDelivery(record, receipt.state);
  updated.receipts = [...record.receipts, { id: receipt.id, state: receipt.state, at: receipt.at, attempt: receipt.attempt }];
  return { records: records.map((item, i) => i === index ? updated : item), duplicate: false };
}

function retryNotification(records, key) {
  if (!Array.isArray(records)) throw new TypeError("Records required");
  const index = records.findIndex(record => record.plan.idempotencyKey === key);
  if (index < 0) throw new Error("Unknown notification");
  const updated = retryDelivery(records[index]);
  return records.map((item, i) => i === index ? updated : item);
}

function cancelNotification(records, key) {
  if (!Array.isArray(records)) throw new TypeError("Records required");
  const index = records.findIndex(record => record.plan.idempotencyKey === key);
  if (index < 0) throw new Error("Unknown notification");
  const record = records[index];
  if (record.deliveryState === "cancelled") return records;
  if (!["queued", "sent", "failed"].includes(record.deliveryState)) throw new Error("Notification cannot be cancelled");
  return records.map((item, i) => i === index ? { ...item, deliveryState: "cancelled" } : item);
}

return { cancelNotification, registerPlan, applyReceipt, retryNotification };
}));
