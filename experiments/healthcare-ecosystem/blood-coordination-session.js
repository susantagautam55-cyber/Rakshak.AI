(function exposeBloodCoordinationSession(root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RakshakBloodCoordinationSession = api;
}(typeof globalThis === "object" ? globalThis : this, () => {
"use strict";

const SESSION_KEY = "rakshak.blood-coordination.v1";
const STAFF_IDS = Object.freeze({
  primary: "STAFF-PRIMARY",
  backup: "STAFF-BACKUP"
});
const REQUEST_LOCATIONS = Object.freeze([
  "Kushma District Hospital",
  "Other sample facility"
]);

function validSession(value, bloodApi) {
  return Boolean(value && value.version === 1 &&
    Array.isArray(value.requests) &&
    Array.isArray(value.notifications) &&
    Number.isSafeInteger(value.sequence) && value.sequence >= 0 &&
    Number.isSafeInteger(value.receiptSequence) && value.receiptSequence >= 0 &&
    Number.isFinite(value.clock) &&
    (value.selectedId === null || typeof value.selectedId === "string") &&
    (value.primaryDuty === undefined || typeof value.primaryDuty === "boolean") &&
    (value.backupDuty === undefined || typeof value.backupDuty === "boolean") &&
    value.requests.every(item => item && /^BLD-\d{4,}$/.test(item.id) &&
      item.isSimulated === true && bloodApi.REQUEST_STATES.includes(item.status) &&
      item.message && Array.isArray(item.history)));
}

function readSession(storage, bloodApi) {
  if (!storage) return { available: false, valid: false, session: null };
  let raw;
  try {
    raw = storage.getItem(SESSION_KEY);
  } catch {
    return { available: false, valid: false, session: null };
  }
  if (!raw) return { available: true, valid: true, session: null };
  try {
    const session = JSON.parse(raw);
    return {
      available: true,
      valid: validSession(session, bloodApi),
      session: validSession(session, bloodApi) ? session : null
    };
  } catch {
    return { available: true, valid: false, session: null };
  }
}

function writeSession(storage, session) {
  if (!storage) return false;
  try {
    storage.setItem(SESSION_KEY, JSON.stringify(session));
    return true;
  } catch {
    return false;
  }
}

function createEmptySession(now) {
  const time = Date.parse(now);
  if (typeof now !== "string" || !Number.isFinite(time)) throw new TypeError("Valid request time required");
  return {
    version: 1,
    requests: [],
    notifications: [],
    sequence: 0,
    receiptSequence: 0,
    clock: time,
    selectedId: null,
    primaryDuty: true,
    backupDuty: true
  };
}

function cancelPatientRequest(options) {
  if (!options || !options.bloodApi || !options.queue ||
      typeof options.requestId !== "string" || !options.requestId.trim()) {
    throw new TypeError("A request reference and blood session services are required");
  }
  const { storage, bloodApi, queue } = options;
  const loaded = readSession(storage, bloodApi);
  if (!loaded.available) throw new Error("This browser tab cannot access the saved request.");
  if (!loaded.valid || !loaded.session) throw new Error("The saved blood workspace could not be read.");
  const session = loaded.session;
  const request = session.requests.find(item => item.id === options.requestId);
  if (!request || !request.intake || request.intake.source !== "patient_portal") {
    throw new Error("Patient portal request not found.");
  }
  const alertSent = [request.message, request.backupMessage]
    .some(message => message && ["sent", "delivered"].includes(message.deliveryState));
  if (request.status !== "submitted" || request.ownerId || alertSent) {
    throw new Error("An alert has been sent or a coordinator has acknowledged this request. Contact the organisation directly for a change.");
  }
  const now = options.now;
  if (typeof now !== "string" || !Number.isFinite(Date.parse(now))) throw new TypeError("Valid cancellation time required");
  const cancellationTime = new Date(Math.max(session.clock, Date.parse(now))).toISOString();
  const cancelledRequest = bloodApi.cancelBloodRequest(request);
  const cancelled = {
    ...cancelledRequest,
    cancelledAt: cancellationTime,
    history: [...cancelledRequest.history, "Patient withdrew the request from the portal."]
  };
  let notifications = session.notifications;
  for (const message of [request.message, request.backupMessage]) {
    if (!message) continue;
    const key = JSON.stringify([message.id, message.recipientId, "in_app"]);
    const record = notifications.find(item => item.plan && item.plan.idempotencyKey === key);
    if (record && ["queued", "sent", "failed"].includes(record.deliveryState)) {
      notifications = queue.cancelQueuedNotification(notifications, key);
    }
  }
  const nextSession = {
    ...session,
    requests: bloodApi.upsertBloodRequest(session.requests, cancelled),
    notifications,
    clock: Date.parse(cancellationTime),
    selectedId: cancelled.id
  };
  if (!writeSession(storage, nextSession)) throw new Error("The cancellation could not be saved in this browser tab.");
  return { request: cancelled, session: nextSession };
}

function submitPatientRequest(options) {
  if (!options || !options.bloodApi || !options.staffApi ||
      !options.planner || !options.queue) throw new TypeError("Blood request services are required");
  const { storage, bloodApi, staffApi, planner, queue } = options;
  const now = options.now;
  const time = Date.parse(now);
  const location = typeof options.location === "string" ? options.location.trim() : "";
  if (typeof now !== "string" || !Number.isFinite(time)) throw new TypeError("Valid request time required");
  if (!REQUEST_LOCATIONS.includes(location)) throw new TypeError("Choose a listed sample location");
  if (options.slipAvailable !== true) throw new Error("A hospital-issued request slip must be available for in-person review");
  if (options.sampleOnly !== true) throw new Error("Only sample information can be submitted in this workspace");

  const loaded = readSession(storage, bloodApi);
  if (!loaded.available) throw new Error("This browser tab cannot retain the request. Enable session storage and try again.");
  if (!loaded.valid) throw new Error("The saved blood workspace cannot be read. Open the workspace and reset its sample session before trying again.");

  const session = loaded.session || createEmptySession(now);
  const roster = staffApi.createStaffRoster("blood-services", [
    { id: STAFF_IDS.primary, role: "coordinator", availability: session.primaryDuty === false ? "unavailable" : "on_duty" },
    { id: STAFF_IDS.backup, role: "coordinator", availability: session.backupDuty === false ? "unavailable" : "on_duty" }
  ]);
  const assignment = bloodApi.selectDutyCoordinators(staffApi.listDutyCoordinators(roster));
  const existingSequence = session.requests.reduce((highest, request) => {
    const match = /^BLD-(\d+)$/.exec(request.id);
    return match ? Math.max(highest, Number(match[1])) : highest;
  }, session.sequence);
  const requestTime = new Date(Math.max(session.clock, time)).toISOString();
  const id = "BLD-" + String(existingSequence + 1).padStart(4, "0");
  const baseRequest = bloodApi.createBloodRequest({
    id,
    coordinatorId: assignment.coordinatorId,
    backupId: assignment.backupId,
    createdAt: requestTime
  });
  const request = {
    ...baseRequest,
    intake: {
      source: "patient_portal",
      location,
      slipStatus: "available_for_in_person_review",
      submittedAt: requestTime
    },
    history: [...baseRequest.history,
      "Patient portal intake recorded. Location: " + location +
      ". Hospital slip marked as available for in-person review."]
  };
  const plan = planner.planNotification(request.message, "in_app", { in_app: true });
  const notificationResult = queue.queueNotification(session.notifications, plan);
  const nextSession = {
    ...session,
    requests: bloodApi.upsertBloodRequest(session.requests, request),
    notifications: notificationResult.records,
    sequence: existingSequence + 1,
    clock: Date.parse(requestTime),
    selectedId: id
  };
  if (!writeSession(storage, nextSession)) throw new Error("The request could not be saved in this browser tab. Please try again.");
  return { request, session: nextSession };
}

return { SESSION_KEY, STAFF_IDS, REQUEST_LOCATIONS, validSession, readSession, writeSession, createEmptySession, submitPatientRequest, cancelPatientRequest };
}));