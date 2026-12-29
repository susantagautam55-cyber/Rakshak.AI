"use strict";

const { createMessage, updateDelivery, updateResponse, retryDelivery, getEscalationStage } = typeof module === "object" && module.exports
  ? require("./message-contract") : globalThis.RakshakMessageContract;

const REQUEST_STATES = Object.freeze(["submitted", "acknowledged", "coordinating", "ready_for_collection", "closed", "cancelled"]);

function selectDutyCoordinators(roster) {
  if (!Array.isArray(roster)) throw new TypeError("Roster required");
  const ids = new Set();
  for (const person of roster) {
    if (!person || typeof person.id !== "string" || !person.id.trim() || ids.has(person.id)) throw new TypeError("Unique coordinator IDs required");
    if (!["on_duty", "unavailable"].includes(person.availability)) throw new TypeError("Invalid availability");
    ids.add(person.id);
  }
  const available = roster.filter(person => person.availability === "on_duty");
  if (available.length < 2) throw new Error("Two on-duty coordinators required; use the manual process");
  return { coordinatorId: available[0].id, backupId: available[1].id };
}

function createBloodRequest({
  id,
  coordinatorId,
  backupId,
  createdAt,
  sourceFacilityId = "sample-facility-kushma",
  sourceFacilityName = "Sample District Hospital",
  receivingOrganizationId = "sample-blood-service-kushma",
  receivingOrganizationName = "Sample Blood Service"
}) {
  if (typeof id !== "string" || !id.trim()) throw new TypeError("Request ID required");
  if (typeof coordinatorId !== "string" || !coordinatorId.trim()) throw new TypeError("Coordinator ID required");
  if (typeof backupId !== "string" || !backupId.trim() || backupId === coordinatorId) throw new TypeError("Distinct backup required");
  if (typeof sourceFacilityId !== "string" || !sourceFacilityId.trim() || typeof sourceFacilityName !== "string" || !sourceFacilityName.trim()) {
    throw new TypeError("Requesting facility is required");
  }
  if (typeof receivingOrganizationId !== "string" || !receivingOrganizationId.trim() || typeof receivingOrganizationName !== "string" || !receivingOrganizationName.trim()) {
    throw new TypeError("Receiving blood service is required");
  }
  const message = createMessage({ id: id + ":primary", type: "blood.request", recipientId: coordinatorId, createdAt });
  return {
    id,
    coordinatorId,
    backupId,
    createdAt,
    sourceFacility: { id: sourceFacilityId, name: sourceFacilityName },
    receivingOrganization: { id: receivingOrganizationId, name: receivingOrganizationName },
    status: "submitted",
    message,
    backupMessage: null,
    ownerId: null,
    fallbackReason: null,
    history: ["Request submitted"],
    isSimulated: true
  };
}

function acknowledgeBloodRequest(request, recipientId, roster) {
  if (!request || request.status !== "submitted") throw new Error("Request is not awaiting acknowledgment");
  const key = recipientId === request.coordinatorId ? "message" : recipientId === request.backupId ? "backupMessage" : null;
  if (!Array.isArray(roster) || !roster.some(person => person && person.id === recipientId && person.availability === "on_duty")) throw new Error("Recipient must be on duty");
  if (!key || !request[key] || request[key].deliveryState !== "delivered") throw new Error("Recipient has no delivered alert");
  return { ...request, status: "acknowledged", history: [...request.history, "Acknowledged by " + recipientId], [key]: updateResponse(request[key], "acknowledged"), acknowledgedBy: recipientId, ownerId: recipientId };
}

function escalateBloodRequest(request, now) {
  if (!request || request.status !== "submitted" || request.backupMessage) throw new Error("Request cannot be escalated");
  if (getEscalationStage(request.message, now) !== "alert_backup") throw new Error("Escalation is not due");
  const backupMessage = createMessage({ id: request.id + ":backup", type: "blood.request", recipientId: request.backupId, createdAt: now });
  return { ...request, message: updateResponse(request.message, "escalated"), history: [...request.history, "Backup alerted"], backupMessage };
}

function beginBloodCoordination(request, recipientId) {
  if (!request || request.ownerId !== recipientId) throw new Error("Only the owner can update this request");
  if (request.pendingHandover) throw new Error("Resolve pending handover first");
  if (request.status !== "acknowledged") throw new Error("Request must be acknowledged first");
  return { ...request, status: "coordinating", history: [...request.history, "Coordination started by " + recipientId] };
}

function markReadyForCollection(request, recipientId) {
  if (!request || request.ownerId !== recipientId) throw new Error("Only the owner can update this request");
  if (request.pendingHandover) throw new Error("Resolve pending handover first");
  if (request.status !== "coordinating") throw new Error("Coordination must be underway first");
  return { ...request, status: "ready_for_collection", history: [...request.history, "Marked ready for collection"] };
}

function closeBloodRequest(request, recipientId) {
  if (!request || request.ownerId !== recipientId) throw new Error("Only the owner can close this request");
  if (request.pendingHandover) throw new Error("Resolve pending handover first");
  if (!request || request.status !== "ready_for_collection") throw new Error("Request must be ready for collection first");
  return { ...request, status: "closed", history: [...request.history, "Request closed"] };
}

function cancelBloodRequest(request) {
  if (!request || !["submitted", "acknowledged", "coordinating", "ready_for_collection"].includes(request.status)) throw new Error("Request is already closed");
  return { ...request, pendingHandover: null, status: "cancelled", history: [...request.history, "Request cancelled"] };
}

function recordBloodDelivery(request, recipientId, next) {
  if (!request || !["submitted", "acknowledged", "coordinating", "ready_for_collection"].includes(request.status)) throw new Error("Request is closed");
  const key = recipientId === request.coordinatorId ? "message" : recipientId === request.backupId ? "backupMessage" : null;
  if (!key || !request[key]) throw new Error("Unknown recipient");
  return { ...request, [key]: updateDelivery(request[key], next), history: [...request.history, recipientId + ": " + next] };
}

function retryBloodDelivery(request, recipientId) {
  if (!request || request.status !== "submitted") throw new Error("Request is not awaiting response");
  const key = recipientId === request.coordinatorId ? "message" : recipientId === request.backupId ? "backupMessage" : null;
  if (!key || !request[key]) throw new Error("Unknown recipient");
  return { ...request, [key]: retryDelivery(request[key]), history: [...request.history, recipientId + ": retry queued"] };
}

function recordManualFallback(request, reason) {
  if (!request || request.status !== "submitted") throw new Error("Request is not awaiting response");
  if (request.fallbackReason) throw new Error("Fallback already requested");
  if (typeof reason !== "string" || !reason.trim()) throw new Error("Fallback reason required");
  return { ...request, fallbackReason: reason.trim(), history: [...request.history, "Manual fallback requested: " + reason.trim()] };
}

function handoverBloodRequest(request, fromId, toId, roster, reason, now) {
  if (!request || !["acknowledged", "coordinating", "ready_for_collection"].includes(request.status)) throw new Error("Request cannot be handed over");
  if (!fromId || request.ownerId !== fromId) throw new Error("Only the owner can hand over");
  if (typeof reason !== "string" || !reason.trim()) throw new Error("Handover reason required");
  if (typeof toId !== "string" || !toId.trim() || toId === fromId) throw new Error("Different coordinator required");
  if (!Array.isArray(roster) || !roster.some(person => person && person.id === toId && person.availability === "on_duty")) throw new Error("Recipient must be on duty");
  if (request.pendingHandover) throw new Error("Handover already pending");
  const time = Date.parse(now);
  if (typeof now !== "string" || !Number.isFinite(time)) throw new Error("Valid handover time required");
  const expiresAt = new Date(time + 240000).toISOString();
  return { ...request, pendingHandover: { fromId, toId, reason: reason.trim(), requestedAt: now, expiresAt }, history: [...request.history, "Handover requested from " + fromId + " to " + toId + ": " + reason.trim()] };
}

function acceptBloodHandover(request, recipientId, roster, now) {
  const transfer = request && request.pendingHandover;
  if (!transfer || !["acknowledged", "coordinating", "ready_for_collection"].includes(request.status)) throw new Error("No active handover");
  const time = Date.parse(now);
  if (typeof now !== "string" || !Number.isFinite(time) || time < Date.parse(transfer.requestedAt) || time >= Date.parse(transfer.expiresAt)) throw new Error("Handover expired or invalid time");
  if (request.ownerId !== transfer.fromId || recipientId !== transfer.toId) throw new Error("Only the intended recipient can accept");
  if (!Array.isArray(roster) || !roster.some(person => person && person.id === recipientId && person.availability === "on_duty")) throw new Error("Recipient must be on duty");
  return { ...request, ownerId: recipientId, pendingHandover: null, history: [...request.history, "Handover accepted by " + recipientId] };
}

function cancelBloodHandover(request, recipientId) {
  if (!request || !request.pendingHandover || request.ownerId !== recipientId) throw new Error("Only the owner can cancel a pending handover");
  return { ...request, pendingHandover: null, history: [...request.history, "Handover cancelled by " + recipientId] };
}

function expireBloodHandover(request, now) {
  if (!request || !request.pendingHandover) throw new Error("No pending handover");
  const time = Date.parse(now);
  const deadline = Date.parse(request.pendingHandover.expiresAt);
  if (typeof now !== "string" || !Number.isFinite(time) || !Number.isFinite(deadline) || time < deadline) throw new Error("Handover is not due to expire");
  return { ...request, pendingHandover: null, history: [...request.history, "Handover expired; owner retained. Manual review required."] };
}

function markUnattendedBloodRequest(request, now) {
  if (!request || request.status !== "submitted" || !request.backupMessage) throw new Error("Backup escalation required");
  if (request.unattendedAt) throw new Error("Request already flagged");
  if (getEscalationStage(request.message, now, request.backupMessage.createdAt) !== "manual_review") throw new Error("Manual escalation is not due");
  return { ...request, unattendedAt: now, history: [...request.history, "Unattended after backup alert; manual review required"] };
}

function recordFallbackOutcome(request, outcome, note) {
  if (!request || request.status !== "submitted" || !request.fallbackReason || request.fallbackOutcome) throw new Error("No open manual fallback");
  if (!["contacted", "unreachable"].includes(outcome)) throw new Error("Invalid contact outcome");
  if (typeof note !== "string" || !note.trim()) throw new Error("Outcome note required");
  return { ...request, fallbackOutcome: outcome, history: [...request.history, "Manual contact " + outcome + ": " + note.trim()] };
}

function summarizeBloodRequest(request, now) {
  if (!request) return { status: "empty", ownerId: null, attention: "none" };
  const time = Date.parse(now);
  if (typeof now !== "string" || !Number.isFinite(time)) throw new TypeError("Valid time required");
  const terminal = ["closed", "cancelled"].includes(request.status);
  let attention = "none";
  if (!terminal && request.pendingHandover && time >= Date.parse(request.pendingHandover.expiresAt)) attention = "handover_expired";
  else if (request.status === "submitted" && (request.unattendedAt || request.fallbackOutcome === "unreachable")) attention = "manual_review";
  else if (request.status === "submitted" && request.backupMessage && getEscalationStage(request.message, now, request.backupMessage.createdAt) === "manual_review") attention = "manual_review_due";
  else if (request.status === "submitted" && !request.backupMessage && getEscalationStage(request.message, now) === "alert_backup") attention = "backup_due";
  else if (request.status === "submitted" && request.fallbackReason && !request.fallbackOutcome) attention = "manual_contact_pending";
  return { status: request.status, ownerId: request.ownerId, attention };
}

function upsertBloodRequest(requests, request) {
  if (!Array.isArray(requests) || !request || request.isSimulated !== true || typeof request.id !== "string") throw new TypeError("Simulated request collection required");
  const index = requests.findIndex(item => item.id === request.id);
  return index < 0 ? [...requests, request] : requests.map((item, i) => i === index ? request : item);
}

function listBloodQueue(requests, now, includeClosed = false) {
  if (!Array.isArray(requests)) throw new TypeError("Request collection required");
  if (typeof includeClosed !== "boolean") throw new TypeError("Boolean includeClosed required");
  if (typeof now !== "string" || !Number.isFinite(Date.parse(now))) throw new TypeError("Valid time required");
  const rank = { manual_review: 0, manual_review_due: 0, handover_expired: 1, backup_due: 2, manual_contact_pending: 3, none: 4 };
  return requests.filter(request => includeClosed || !["closed", "cancelled"].includes(request.status))
    .map(request => ({
      id: request.id,
      createdAt: request.createdAt,
      sourceFacility: { ...request.sourceFacility },
      receivingOrganization: { ...request.receivingOrganization },
      ...summarizeBloodRequest(request, now)
    }))
    .sort((a, b) => rank[a.attention] - rank[b.attention] || Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id));
}

function summarizeBloodQueue(requests, now) {
  const entries = listBloodQueue(requests, now, true);
  const counts = { total: entries.length, active: 0, submitted: 0, acknowledged: 0, coordinating: 0, ready_for_collection: 0, closed: 0, cancelled: 0, attention: 0 };
  for (const entry of entries) {
    counts[entry.status]++;
    if (!["closed", "cancelled"].includes(entry.status)) {
      counts.active++;
      if (entry.attention !== "none") counts.attention++;
    }
  }
  return counts;
}

const api = { summarizeBloodQueue, upsertBloodRequest, listBloodQueue, summarizeBloodRequest, recordFallbackOutcome, markUnattendedBloodRequest, expireBloodHandover, acceptBloodHandover, cancelBloodHandover, handoverBloodRequest, selectDutyCoordinators, recordManualFallback, retryBloodDelivery, REQUEST_STATES, createBloodRequest, acknowledgeBloodRequest, escalateBloodRequest, beginBloodCoordination, markReadyForCollection, closeBloodRequest, cancelBloodRequest, recordBloodDelivery };
if (typeof module === "object" && module.exports) module.exports = api;
else globalThis.RakshakBloodPreview = api;
