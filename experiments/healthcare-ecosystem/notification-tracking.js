"use strict";

const { updateDelivery, retryDelivery, getMessagePolicy } = typeof module === "object" && module.exports
  ? require("./message-contract") : globalThis.RakshakMessageContract;

const PLAN_FIELDS = Object.freeze(["messageId", "recipientId", "channel", "template", "priority", "idempotencyKey", "isSimulated"]);

const RECEIPT_FIELDS = Object.freeze(["id", "state", "at", "attempt"]);
const DELIVERY_STATES = Object.freeze(["sent", "delivered", "failed"]);
const CHANNELS = Object.freeze(["in_app", "push", "sms", "voice"]);

function assertReceipt(receipt) {
  if (!receipt || typeof receipt !== "object" || Array.isArray(receipt)) {
    throw new TypeError("Plain provider receipt required");
  }
  const prototype = Object.getPrototypeOf(receipt);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new TypeError("Plain provider receipt required");
  }
  const keys = Reflect.ownKeys(receipt);
  if (keys.length !== RECEIPT_FIELDS.length ||
      keys.some(key => typeof key !== "string" || !RECEIPT_FIELDS.includes(key))) {
    throw new TypeError("Unexpected provider receipt fields");
  }
  for (const field of RECEIPT_FIELDS) {
    const descriptor = Object.getOwnPropertyDescriptor(receipt, field);
    if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, "value") || !descriptor.enumerable) {
      throw new TypeError("Provider receipt fields must be plain values");
    }
  }
  if (typeof receipt.id !== "string" || !receipt.id.trim() ||
      !DELIVERY_STATES.includes(receipt.state) ||
      typeof receipt.at !== "string" || !Number.isFinite(Date.parse(receipt.at)) ||
      !Number.isSafeInteger(receipt.attempt) || receipt.attempt < 1) {
    throw new TypeError("Invalid provider receipt");
  }
}

function assertRevocation(recipientId, channel, at) {
  if (typeof recipientId !== "string" || !recipientId.trim()) throw new TypeError("Recipient required");
  if (!CHANNELS.includes(channel)) throw new TypeError("Unknown channel");
  if (typeof at !== "string" || !Number.isFinite(Date.parse(at))) throw new TypeError("Valid revocation time required");
}

function assertNotificationPlan(plan) {
  if (!plan || typeof plan !== "object" || Array.isArray(plan)) throw new TypeError("Plain notification plan required");
  const prototype = Object.getPrototypeOf(plan);
  if (prototype !== Object.prototype && prototype !== null) throw new TypeError("Plain notification plan required");
  const keys = Reflect.ownKeys(plan);
  if (keys.length !== PLAN_FIELDS.length || keys.some(key => typeof key !== "string" || !PLAN_FIELDS.includes(key))) {
    throw new TypeError("Unexpected notification plan fields");
  }
  for (const field of PLAN_FIELDS) {
    const descriptor = Object.getOwnPropertyDescriptor(plan, field);
    if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, "value") || !descriptor.enumerable) {
      throw new TypeError("Notification plan fields must be plain values");
    }
  }
}

function registerPlan(records, plan) {
  if (!Array.isArray(records)) throw new TypeError("Records required");
  assertNotificationPlan(plan);
  if (plan.isSimulated !== true || typeof plan.idempotencyKey !== "string" || !plan.idempotencyKey) throw new TypeError("Simulated plan required");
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
  const safePlan = Object.fromEntries(PLAN_FIELDS.map(field => [field, plan[field]]));
  const record = { plan: safePlan, deliveryState: "queued", attempts: 1, receipts: [] };
  return { records: [...records, record], duplicate: false };
}

function applyReceipt(records, key, receipt) {
  if (!Array.isArray(records)) throw new TypeError("Records required");
  assertReceipt(receipt);
  const index = records.findIndex(record => record.plan.idempotencyKey === key);
  if (index < 0) throw new Error("Unknown notification");
  const record = records[index];
  const prior = record.receipts.find(item => item.id === receipt.id);
  if (prior) {
    if (prior.state !== receipt.state || prior.at !== receipt.at || prior.attempt !== receipt.attempt) throw new Error("Conflicting receipt");
    return { records, duplicate: true };
  }
  const receiptAlreadyUsed = records.some((item, i) => i !== index && item.receipts.some(entry => entry.id === receipt.id));
  if (receiptAlreadyUsed) throw new Error("Receipt ID already used by another notification");
  if (record.deliveryState === "cancelled") throw new Error("Cancelled notification cannot accept a receipt");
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
  if (records[index].consentRevoked === true) throw new Error("Consent revoked; notification cannot be retried");
  const updated = retryDelivery(records[index]);
  return records.map((item, i) => i === index ? updated : item);
}

function revokeNotificationConsent(records, recipientId, channel, at) {
  if (!Array.isArray(records)) throw new TypeError("Records required");
  assertRevocation(recipientId, channel, at);
  let cancelled = 0;
  let inFlight = 0;
  let alreadyDelivered = 0;
  let alreadyCancelled = 0;
  const next = records.map(record => {
    if (record.plan.recipientId !== recipientId || record.plan.channel !== channel) return record;
    if (record.consentRevoked === true) {
      if (record.deliveryState === "cancelled") alreadyCancelled++;
      else if (record.deliveryState === "sent") inFlight++;
      else if (record.deliveryState === "delivered") alreadyDelivered++;
      return record;
    }
    if (record.deliveryState === "queued" || record.deliveryState === "failed") {
      cancelled++;
      return { ...record, deliveryState: "cancelled", consentRevoked: true, consentRevokedAt: at };
    }
    if (record.deliveryState === "sent") {
      inFlight++;
      return { ...record, consentRevoked: true, consentRevokedAt: at };
    }
    if (record.deliveryState === "delivered") {
      alreadyDelivered++;
      return { ...record, consentRevoked: true, consentRevokedAt: at };
    }
    if (record.deliveryState === "cancelled") {
      alreadyCancelled++;
      return { ...record, consentRevoked: true, consentRevokedAt: at };
    }
    throw new Error("Invalid delivery state");
  });
  return { records: next, cancelled, inFlight, alreadyDelivered, alreadyCancelled };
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

const api = { cancelNotification, registerPlan, applyReceipt, retryNotification, revokeNotificationConsent };
if (typeof module === "object" && module.exports) module.exports = api;
else globalThis.RakshakNotificationTracking = api;
