"use strict";

const { createMessage, updateDelivery, updateResponse } = typeof module === "object" && module.exports
  ? require("./message-contract") : globalThis.RakshakMessageContract;

const REQUEST_STATES = Object.freeze(["submitted", "acknowledged", "arrangements_ready", "closed", "cancelled"]);

function createBloodRequest({ id, coordinatorId, backupId, createdAt }) {
  if (typeof id !== "string" || !id.trim()) throw new TypeError("Request ID required");
  if (typeof backupId !== "string" || !backupId.trim() || backupId === coordinatorId) throw new TypeError("Distinct backup required");
  const message = createMessage({ id: id + ":primary", type: "blood.request", recipientId: coordinatorId, createdAt });
  return { id, coordinatorId, backupId, createdAt, status: "submitted", message, backupMessage: null, isSimulated: true };
}

function acknowledgeBloodRequest(request, recipientId) {
  if (!request || request.status !== "submitted") throw new Error("Request is not awaiting acknowledgment");
  const key = recipientId === request.coordinatorId ? "message" : recipientId === request.backupId ? "backupMessage" : null;
  if (!key || !request[key]) throw new Error("Recipient has no active alert");
  return { ...request, status: "acknowledged", [key]: updateResponse(request[key], "acknowledged"), acknowledgedBy: recipientId };
}

function escalateBloodRequest(request, now) {
  if (!request || request.status !== "submitted" || request.backupMessage) throw new Error("Request cannot be escalated");
  const elapsed = Date.parse(now) - Date.parse(request.createdAt);
  if (!Number.isFinite(elapsed) || elapsed < 240000) throw new Error("Escalation is not due");
  const backupMessage = createMessage({ id: request.id + ":backup", type: "blood.request", recipientId: request.backupId, createdAt: now });
  return { ...request, message: updateResponse(request.message, "escalated"), backupMessage };
}

function markArrangementsReady(request) {
  if (!request || request.status !== "acknowledged") throw new Error("Request must be acknowledged first");
  return { ...request, status: "arrangements_ready" };
}

function closeBloodRequest(request) {
  if (!request || request.status !== "arrangements_ready") throw new Error("Arrangements must be recorded first");
  return { ...request, status: "closed" };
}

function cancelBloodRequest(request) {
  if (!request || !["submitted", "acknowledged", "arrangements_ready"].includes(request.status)) throw new Error("Request is already closed");
  return { ...request, status: "cancelled" };
}

function recordBloodDelivery(request, recipientId, next) {
  if (!request || !["submitted", "acknowledged", "arrangements_ready"].includes(request.status)) throw new Error("Request is closed");
  const key = recipientId === request.coordinatorId ? "message" : recipientId === request.backupId ? "backupMessage" : null;
  if (!key || !request[key]) throw new Error("Unknown recipient");
  return { ...request, [key]: updateDelivery(request[key], next) };
}

const api = { REQUEST_STATES, createBloodRequest, acknowledgeBloodRequest, escalateBloodRequest, markArrangementsReady, closeBloodRequest, cancelBloodRequest, recordBloodDelivery };
if (typeof module === "object" && module.exports) module.exports = api;
else globalThis.RakshakBloodPreview = api;
