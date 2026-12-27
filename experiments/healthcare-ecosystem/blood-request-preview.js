"use strict";

const {
  createMessage,
  updateDelivery,
  updateResponse,
  retryDelivery,
  getEscalationStage,
  DELIVERY_STATES,
  RESPONSE_STATES
} = typeof module === "object" && module.exports
  ? require("./message-contract") : globalThis.RakshakMessageContract;

const REQUEST_STATES = Object.freeze(["submitted", "acknowledged", "arrangements_ready", "closed", "cancelled"]);
const ACTIVE_STATES = Object.freeze(["submitted", "acknowledged", "arrangements_ready"]);
const HANDOVER_WINDOW_MS = 240000;
const MAX_NOTE_LENGTH = 200;

function validTimestamp(value) {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

function isCoordinatorOnDuty(roster, staffId) {
  return Array.isArray(roster) && roster.some(person =>
    person && person.id === staffId &&
    person.role === "coordinator" &&
    person.availability === "on_duty"
  );
}

function validateRequestMessage(message, expectedId, expectedRecipient, createdAt) {
  if (!message || typeof message !== "object" || Array.isArray(message) ||
      message.isSimulated !== true || message.id !== expectedId ||
      message.type !== "blood.request" || message.recipientId !== expectedRecipient ||
      message.createdAt !== createdAt || !validTimestamp(message.createdAt) ||
      !DELIVERY_STATES.includes(message.deliveryState) ||
      !RESPONSE_STATES.includes(message.responseState) ||
      !Number.isSafeInteger(message.attempts) || message.attempts < 1 || message.attempts > 3) {
    throw new TypeError("Invalid simulated blood notification");
  }
}

function assertBloodRequest(request) {
  if (!request || typeof request !== "object" || Array.isArray(request) ||
      request.isSimulated !== true ||
      typeof request.id !== "string" || !request.id.trim() ||
      typeof request.coordinatorId !== "string" || !request.coordinatorId.trim() ||
      typeof request.backupId !== "string" || !request.backupId.trim() ||
      request.coordinatorId === request.backupId ||
      !validTimestamp(request.createdAt) ||
      !REQUEST_STATES.includes(request.status) ||
      !Array.isArray(request.history) ||
      request.history.some(entry => typeof entry !== "string" || !entry.trim()) ||
      (request.ownerId !== null && (typeof request.ownerId !== "string" || !request.ownerId.trim())) ||
      (request.fallbackReason !== null && typeof request.fallbackReason !== "string")) {
    throw new TypeError("Invalid simulated blood request");
  }

  validateRequestMessage(request.message, request.id + ":primary", request.coordinatorId, request.createdAt);
  if (request.backupMessage !== null && request.backupMessage !== undefined) {
    validateRequestMessage(request.backupMessage, request.id + ":backup", request.backupId, request.backupMessage.createdAt);
    if (Date.parse(request.backupMessage.createdAt) < Date.parse(request.createdAt)) {
      throw new TypeError("Backup notification predates the request");
    }
  }

  if (request.pendingHandover !== null && request.pendingHandover !== undefined) {
    const transfer = request.pendingHandover;
    if (!transfer || typeof transfer.fromId !== "string" || !transfer.fromId.trim() ||
        typeof transfer.toId !== "string" || !transfer.toId.trim() ||
        transfer.fromId === transfer.toId || transfer.fromId !== request.ownerId ||
        typeof transfer.reason !== "string" || !transfer.reason.trim() ||
        !validTimestamp(transfer.requestedAt) || !validTimestamp(transfer.expiresAt) ||
        Date.parse(transfer.expiresAt) <= Date.parse(transfer.requestedAt)) {
      throw new TypeError("Invalid pending handover");
    }
  }

  if (request.unattendedAt !== undefined && !validTimestamp(request.unattendedAt)) {
    throw new TypeError("Invalid unattended timestamp");
  }
  if (request.fallbackOutcome !== undefined && !["contacted", "unreachable"].includes(request.fallbackOutcome)) {
    throw new TypeError("Invalid manual fallback outcome");
  }
  if (request.handoverReviewRequired !== undefined && typeof request.handoverReviewRequired !== "boolean") {
    throw new TypeError("Invalid handover review state");
  }
  if (request.handoverExpiredAt !== undefined && request.handoverExpiredAt !== null && !validTimestamp(request.handoverExpiredAt)) {
    throw new TypeError("Invalid handover expiry time");
  }
  if (request.handoverReviewRequired === true && (!request.ownerId || !validTimestamp(request.handoverExpiredAt))) {
    throw new TypeError("Handover review requires an owner and expiry time");
  }
  const reviewFields = [request.handoverReviewedAt, request.handoverReviewedBy, request.handoverReviewNote];
  const reviewFieldCount = reviewFields.filter(value => value !== undefined && value !== null).length;
  if (reviewFieldCount !== 0 && reviewFieldCount !== 3) throw new TypeError("Incomplete handover review");
  if (request.handoverReviewRequired === true && reviewFieldCount !== 0) throw new TypeError("Handover review is already recorded");
  if (request.handoverExpiredAt && request.handoverReviewRequired !== true && reviewFieldCount !== 3) {
    throw new TypeError("Expired handover must be reviewed before clearing its state");
  }
  if (reviewFieldCount === 3 && (
    !validTimestamp(request.handoverReviewedAt) ||
    typeof request.handoverReviewedBy !== "string" || !request.handoverReviewedBy.trim() ||
    typeof request.handoverReviewNote !== "string" || !request.handoverReviewNote.trim() ||
    request.handoverReviewNote.length > MAX_NOTE_LENGTH ||
    !validTimestamp(request.handoverExpiredAt) ||
    Date.parse(request.handoverReviewedAt) < Date.parse(request.handoverExpiredAt)
  )) {
    throw new TypeError("Invalid handover review");
  }
  return request;
}

function selectDutyCoordinators(roster) {
  if (!Array.isArray(roster)) throw new TypeError("Roster required");
  const ids = new Set();
  for (const person of roster) {
    if (!person || typeof person.id !== "string" || !person.id.trim() || ids.has(person.id)) {
      throw new TypeError("Unique coordinator IDs required");
    }
    if (person.role !== "coordinator" || !["on_duty", "unavailable"].includes(person.availability)) {
      throw new TypeError("Coordinator roster required");
    }
    ids.add(person.id);
  }
  const available = roster.filter(person => person.availability === "on_duty");
  if (available.length < 2) throw new Error("Two on-duty coordinators required; use the manual process");
  return { coordinatorId: available[0].id, backupId: available[1].id };
}

function createBloodRequest(input = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new TypeError("Request details required");
  const { id, coordinatorId, backupId, createdAt } = input;
  if (typeof id !== "string" || !id.trim()) throw new TypeError("Request ID required");
  if (typeof coordinatorId !== "string" || !coordinatorId.trim()) throw new TypeError("Primary coordinator required");
  if (typeof backupId !== "string" || !backupId.trim() || backupId === coordinatorId) {
    throw new TypeError("Distinct backup coordinator required");
  }
  const message = createMessage({ id: id + ":primary", type: "blood.request", recipientId: coordinatorId, createdAt });
  return {
    id, coordinatorId, backupId, createdAt, status: "submitted",
    message, backupMessage: null, ownerId: null, fallbackReason: null,
    handoverReviewRequired: false, handoverExpiredAt: null,
    handoverReviewedAt: null, handoverReviewedBy: null, handoverReviewNote: null,
    history: ["Request submitted"], isSimulated: true
  };
}

function selectRequestMessage(request, role) {
  if (!request || !["primary", "backup"].includes(role)) {
    return { recipientId: null, message: null };
  }
  if (role === "primary") {
    return { recipientId: request.coordinatorId || null, message: request.message || null };
  }
  return { recipientId: request.backupId || null, message: request.backupMessage || null };
}

function acknowledgeBloodRequest(request, recipientId, roster) {
  assertBloodRequest(request);
  if (request.status !== "submitted") throw new Error("Request is not awaiting acknowledgment");
  const key = recipientId === request.coordinatorId ? "message" : recipientId === request.backupId ? "backupMessage" : null;
  if (!key || !isCoordinatorOnDuty(roster, recipientId)) throw new Error("Recipient must be an on-duty coordinator");
  if (!request[key] || request[key].deliveryState !== "delivered") throw new Error("Recipient has no delivered alert");
  return {
    ...request,
    status: "acknowledged",
    history: [...request.history, "Acknowledged by " + recipientId],
    [key]: updateResponse(request[key], "acknowledged"),
    acknowledgedBy: recipientId,
    ownerId: recipientId
  };
}

function escalateBloodRequest(request, now) {
  assertBloodRequest(request);
  if (request.status !== "submitted" || request.backupMessage) throw new Error("Request cannot be escalated");
  if (getEscalationStage(request.message, now) !== "alert_backup") throw new Error("Escalation is not due");
  const backupMessage = createMessage({
    id: request.id + ":backup",
    type: "blood.request",
    recipientId: request.backupId,
    createdAt: now
  });
  return {
    ...request,
    message: updateResponse(request.message, "escalated"),
    history: [...request.history, "Backup alerted"],
    backupMessage
  };
}

function markArrangementsReady(request, recipientId) {
  assertBloodRequest(request);
  if (request.ownerId !== recipientId) throw new Error("Only the owner can update this request");
  if (request.pendingHandover) throw new Error("Resolve pending handover first");
  if (request.handoverReviewRequired) throw new Error("Review the expired handover first");
  if (request.status !== "acknowledged") throw new Error("Request must be acknowledged first");
  return { ...request, status: "arrangements_ready", history: [...request.history, "Arrangements marked ready"] };
}

function closeBloodRequest(request, recipientId) {
  assertBloodRequest(request);
  if (request.ownerId !== recipientId) throw new Error("Only the owner can close this request");
  if (request.pendingHandover) throw new Error("Resolve pending handover first");
  if (request.handoverReviewRequired) throw new Error("Review the expired handover first");
  if (request.status !== "arrangements_ready") throw new Error("Arrangements must be recorded first");
  return { ...request, status: "closed", history: [...request.history, "Request closed"] };
}

function cancelBloodRequest(request) {
  assertBloodRequest(request);
  if (!ACTIVE_STATES.includes(request.status)) throw new Error("Request is already closed");
  return {
    ...request,
    pendingHandover: null,
    status: "cancelled",
    history: [...request.history, "Request cancelled"]
  };
}

function recordBloodDelivery(request, recipientId, next) {
  assertBloodRequest(request);
  if (!ACTIVE_STATES.includes(request.status)) throw new Error("Request is closed");
  const key = recipientId === request.coordinatorId ? "message" : recipientId === request.backupId ? "backupMessage" : null;
  if (!key || !request[key]) throw new Error("Unknown notification recipient");
  return {
    ...request,
    [key]: updateDelivery(request[key], next),
    history: [...request.history, recipientId + ": " + next]
  };
}

function retryBloodDelivery(request, recipientId, roster) {
  assertBloodRequest(request);
  if (request.status !== "submitted") throw new Error("Request is not awaiting response");
  const key = recipientId === request.coordinatorId ? "message" : recipientId === request.backupId ? "backupMessage" : null;
  if (!key || !request[key]) throw new Error("Unknown notification recipient");
  if (!isCoordinatorOnDuty(roster, recipientId)) throw new Error("Retry requires the assigned on-duty coordinator");
  return {
    ...request,
    [key]: retryDelivery(request[key]),
    history: [...request.history, recipientId + ": retry queued"]
  };
}

function recordManualFallback(request, reason) {
  assertBloodRequest(request);
  if (request.status !== "submitted") throw new Error("Request is not awaiting response");
  if (request.fallbackReason) throw new Error("Fallback already requested");
  if (typeof reason !== "string" || !reason.trim() || reason.trim().length > MAX_NOTE_LENGTH) {
    throw new Error("Fallback reason must contain 1 to 200 characters");
  }
  return {
    ...request,
    fallbackReason: reason.trim(),
    history: [...request.history, "Manual fallback requested: " + reason.trim()]
  };
}

function handoverBloodRequest(request, fromId, toId, roster, reason, now) {
  assertBloodRequest(request);
  if (!["acknowledged", "arrangements_ready"].includes(request.status)) throw new Error("Request cannot be handed over");
  if (!fromId || request.ownerId !== fromId) throw new Error("Only the owner can hand over");
  if (request.handoverReviewRequired) throw new Error("Review the expired handover first");
  if (typeof reason !== "string" || !reason.trim() || reason.trim().length > MAX_NOTE_LENGTH) {
    throw new Error("Handover reason must contain 1 to 200 characters");
  }
  if (typeof toId !== "string" || !toId.trim() || toId === fromId ||
      !isCoordinatorOnDuty(roster, toId)) {
    throw new Error("Handover recipient must be a different on-duty coordinator");
  }
  if (request.pendingHandover) throw new Error("Handover already pending");
  if (!validTimestamp(now)) throw new Error("Valid handover time required");
  const expiresAt = new Date(Date.parse(now) + HANDOVER_WINDOW_MS).toISOString();
  return {
    ...request,
    pendingHandover: { fromId, toId, reason: reason.trim(), requestedAt: now, expiresAt },
    history: [...request.history, "Handover requested from " + fromId + " to " + toId + ": " + reason.trim()]
  };
}

function acceptBloodHandover(request, recipientId, roster, now) {
  assertBloodRequest(request);
  const transfer = request.pendingHandover;
  if (!transfer || !["acknowledged", "arrangements_ready"].includes(request.status)) {
    throw new Error("No active handover");
  }
  if (!validTimestamp(now) ||
      Date.parse(now) < Date.parse(transfer.requestedAt) ||
      Date.parse(now) >= Date.parse(transfer.expiresAt)) {
    throw new Error("Handover expired or invalid time");
  }
  if (request.ownerId !== transfer.fromId || recipientId !== transfer.toId) {
    throw new Error("Only the intended recipient can accept");
  }
  if (!isCoordinatorOnDuty(roster, recipientId)) throw new Error("Recipient must be an on-duty coordinator");
  return {
    ...request,
    ownerId: recipientId,
    pendingHandover: null,
    history: [...request.history, "Handover accepted by " + recipientId]
  };
}

function cancelBloodHandover(request, recipientId, now) {
  assertBloodRequest(request);
  if (!request.pendingHandover || request.ownerId !== recipientId) {
    throw new Error("Only the owner can cancel a pending handover");
  }
  if (!validTimestamp(now)) throw new Error("Valid cancellation time required");
  if (Date.parse(now) >= Date.parse(request.pendingHandover.expiresAt)) {
    throw new Error("Expire overdue handover instead of cancelling it");
  }
  return {
    ...request,
    pendingHandover: null,
    history: [...request.history, "Handover cancelled by " + recipientId]
  };
}

function expireBloodHandover(request, now) {
  assertBloodRequest(request);
  if (!request.pendingHandover) throw new Error("No pending handover");
  const deadline = Date.parse(request.pendingHandover.expiresAt);
  if (!validTimestamp(now) || Date.parse(now) < deadline) throw new Error("Handover is not due to expire");
  return {
    ...request,
    pendingHandover: null,
    handoverReviewRequired: true,
    handoverExpiredAt: now,
    handoverReviewedAt: null,
    handoverReviewedBy: null,
    handoverReviewNote: null,
    history: [...request.history, "Handover expired; owner retained. Manual review required."]
  };
}

function resolveBloodHandoverReview(request, recipientId, roster, note, now) {
  assertBloodRequest(request);
  if (!request.handoverReviewRequired || !["acknowledged", "arrangements_ready"].includes(request.status)) {
    throw new Error("No active handover review");
  }
  if (request.ownerId !== recipientId || !isCoordinatorOnDuty(roster, recipientId)) {
    throw new Error("Only the on-duty request owner can review the expired handover");
  }
  if (typeof note !== "string" || !note.trim() || note.trim().length > MAX_NOTE_LENGTH) {
    throw new Error("Review note must contain 1 to 200 characters");
  }
  if (!validTimestamp(now) || Date.parse(now) < Date.parse(request.handoverExpiredAt)) {
    throw new Error("Valid review time after handover expiry required");
  }
  return {
    ...request,
    handoverReviewRequired: false,
    handoverReviewedAt: now,
    handoverReviewedBy: recipientId,
    handoverReviewNote: note.trim(),
    history: [...request.history, "Expired handover reviewed by " + recipientId + ": " + note.trim()]
  };
}

function markUnattendedBloodRequest(request, now) {
  assertBloodRequest(request);
  if (request.status !== "submitted" || !request.backupMessage) throw new Error("Backup escalation required");
  if (request.unattendedAt) throw new Error("Request already flagged");
  if (getEscalationStage(request.message, now, request.backupMessage.createdAt) !== "manual_review") {
    throw new Error("Manual escalation is not due");
  }
  return {
    ...request,
    unattendedAt: now,
    history: [...request.history, "Unattended after backup alert; manual review required"]
  };
}

function recordFallbackOutcome(request, outcome, note) {
  assertBloodRequest(request);
  if (request.status !== "submitted" || !request.fallbackReason || request.fallbackOutcome) {
    throw new Error("No open manual fallback");
  }
  if (!["contacted", "unreachable"].includes(outcome)) throw new Error("Invalid contact outcome");
  if (typeof note !== "string" || !note.trim() || note.trim().length > MAX_NOTE_LENGTH) {
    throw new Error("Outcome note must contain 1 to 200 characters");
  }
  return {
    ...request,
    fallbackOutcome: outcome,
    history: [...request.history, "Manual contact " + outcome + ": " + note.trim()]
  };
}

function summarizeBloodRequest(request, now) {
  if (!request) return { status: "empty", ownerId: null, attention: "none" };
  assertBloodRequest(request);
  if (!validTimestamp(now)) throw new TypeError("Valid time required");
  const terminal = ["closed", "cancelled"].includes(request.status);
  let attention = "none";
  if (!terminal && (request.handoverReviewRequired ||
      (request.pendingHandover && Date.parse(now) >= Date.parse(request.pendingHandover.expiresAt)))) {
    attention = "handover_expired";
  } else if (!terminal && request.status === "submitted" &&
      (request.unattendedAt || request.fallbackOutcome === "unreachable")) {
    attention = "manual_review";
  } else if (!terminal && request.status === "submitted" && request.backupMessage &&
      getEscalationStage(request.message, now, request.backupMessage.createdAt) === "manual_review") {
    attention = "manual_review_due";
  } else if (!terminal && request.status === "submitted" && !request.backupMessage &&
      getEscalationStage(request.message, now) === "alert_backup") {
    attention = "backup_due";
  } else if (!terminal && request.status === "submitted" && request.fallbackReason && !request.fallbackOutcome) {
    attention = "manual_contact_pending";
  }
  return { status: request.status, ownerId: request.ownerId, attention };
}

function upsertBloodRequest(requests, request) {
  if (!Array.isArray(requests)) throw new TypeError("Request collection required");
  requests.forEach(assertBloodRequest);
  assertBloodRequest(request);
  const index = requests.findIndex(item => item.id === request.id);
  return index < 0 ? [...requests, request] : requests.map((item, i) => i === index ? request : item);
}

function listBloodQueue(requests, now, includeClosed = false) {
  if (!Array.isArray(requests)) throw new TypeError("Request collection required");
  if (typeof includeClosed !== "boolean") throw new TypeError("Boolean includeClosed required");
  if (!validTimestamp(now)) throw new TypeError("Valid time required");
  requests.forEach(assertBloodRequest);
  const rank = { manual_review: 0, manual_review_due: 0, handover_expired: 1, backup_due: 2, manual_contact_pending: 3, none: 4 };
  return requests.filter(request => includeClosed || !["closed", "cancelled"].includes(request.status))
    .map(request => ({ id: request.id, createdAt: request.createdAt, ...summarizeBloodRequest(request, now) }))
    .sort((a, b) => rank[a.attention] - rank[b.attention] ||
      Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id));
}

function summarizeBloodQueue(requests, now) {
  const entries = listBloodQueue(requests, now, true);
  const counts = {
    total: entries.length, active: 0, submitted: 0, acknowledged: 0,
    arrangements_ready: 0, closed: 0, cancelled: 0, attention: 0
  };
  for (const entry of entries) {
    counts[entry.status]++;
    if (!["closed", "cancelled"].includes(entry.status)) {
      counts.active++;
      if (entry.attention !== "none") counts.attention++;
    }
  }
  return counts;
}

const api = {
  summarizeBloodQueue, upsertBloodRequest, listBloodQueue, summarizeBloodRequest,
  recordFallbackOutcome, markUnattendedBloodRequest, resolveBloodHandoverReview, expireBloodHandover,
  acceptBloodHandover, cancelBloodHandover, handoverBloodRequest,
  selectDutyCoordinators, selectRequestMessage, recordManualFallback,
  retryBloodDelivery, REQUEST_STATES, createBloodRequest, acknowledgeBloodRequest,
  escalateBloodRequest, markArrangementsReady, closeBloodRequest,
  cancelBloodRequest, recordBloodDelivery
};

if (typeof module === "object" && module.exports) module.exports = api;
else globalThis.RakshakBloodPreview = api;
