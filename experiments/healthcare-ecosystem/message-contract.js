(function exposeMessageContract(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RakshakMessageContract = api;
}(typeof globalThis === "object" ? globalThis : this, () => {
"use strict";

const MESSAGE_TYPES = Object.freeze(["blood.request", "appointment.update", "appointment.requested", "appointment.confirmed", "appointment.completed", "appointment.cancelled_by_patient", "appointment.cancelled", "staff.update", "emergency.candidate"]);
const DELIVERY_STATES = Object.freeze(["queued", "sent", "delivered", "failed"]);
const RESPONSE_STATES = Object.freeze(["pending", "acknowledged", "escalated"]);

function createMessage({ id, type, recipientId, createdAt }) {
  if (typeof id !== "string" || !id.trim()) throw new TypeError("Message ID required");
  if (!MESSAGE_TYPES.includes(type)) throw new TypeError("Unknown message type");
  if (typeof recipientId !== "string" || !recipientId.trim()) throw new TypeError("Recipient required");
  if (typeof createdAt !== "string" || !Number.isFinite(Date.parse(createdAt))) throw new TypeError("Valid timestamp required");
  return {
    id, type, recipientId, createdAt,
    isSimulated: true,
    attempts: 1,
    deliveryState: "queued",
    responseState: "pending"
  };
}

function updateDelivery(message, next) {
  if (!message || !DELIVERY_STATES.includes(message.deliveryState)) throw new TypeError("Invalid message");
  const transitions = { queued: ["sent", "failed"], sent: ["delivered", "failed"], delivered: [], failed: [] };
  if (!transitions[message.deliveryState].includes(next)) throw new Error("Invalid delivery transition");
  return { ...message, deliveryState: next };
}

function updateResponse(message, next) {
  if (!message || !RESPONSE_STATES.includes(message.responseState)) throw new TypeError("Invalid message");
  const transitions = { pending: ["acknowledged", "escalated"], escalated: ["acknowledged"], acknowledged: [] };
  if (!transitions[message.responseState].includes(next)) throw new Error("Invalid response transition");
  return { ...message, responseState: next };
}

function retryDelivery(message) {
  if (!message || message.deliveryState !== "failed") throw new Error("Only failed messages can be retried");
  if (!Number.isInteger(message.attempts) || message.attempts >= 3) throw new Error("Retry limit reached");
  return { ...message, attempts: message.attempts + 1, deliveryState: "queued" };
}

const PRIORITY_POLICIES = Object.freeze({
  routine: Object.freeze({ acknowledgementMs: 900000, backupMs: 900000 }),
  urgent: Object.freeze({ acknowledgementMs: 240000, backupMs: 240000 }),
  critical: Object.freeze({ acknowledgementMs: 60000, backupMs: 120000 })
});

function getMessagePolicy(type) {
  const priorities = {
    "blood.request": "urgent",
    "appointment.update": "routine",
    "appointment.requested": "routine",
    "appointment.confirmed": "routine",
    "appointment.completed": "routine",
    "appointment.cancelled": "routine",
    "appointment.cancelled_by_patient": "routine",
    "staff.update": "routine",
    "emergency.candidate": "critical"
  };
  if (!MESSAGE_TYPES.includes(type)) throw new TypeError("Unknown message type");
  const priority = priorities[type];
  return { priority, ...PRIORITY_POLICIES[priority] };
}

function getEscalationStage(message, now, backupCreatedAt = null) {
  if (!message || !RESPONSE_STATES.includes(message.responseState)) throw new TypeError("Invalid message");
  const policy = getMessagePolicy(message.type);
  const time = Date.parse(now);
  const created = Date.parse(message.createdAt);
  if (typeof now !== "string" || !Number.isFinite(time) || !Number.isFinite(created) || time < created) throw new TypeError("Valid time required");
  if (message.responseState === "acknowledged") return "none";
  if (backupCreatedAt !== null) {
    const backup = Date.parse(backupCreatedAt);
    if (typeof backupCreatedAt !== "string" || !Number.isFinite(backup) || backup < created || time < backup) throw new TypeError("Invalid backup time");
    return time - backup >= policy.backupMs ? "manual_review" : "waiting_backup";
  }
  return time - created >= policy.acknowledgementMs ? "alert_backup" : "waiting_primary";
}

return { PRIORITY_POLICIES, getMessagePolicy, getEscalationStage, retryDelivery, MESSAGE_TYPES, DELIVERY_STATES, RESPONSE_STATES, createMessage, updateDelivery, updateResponse };
}));
