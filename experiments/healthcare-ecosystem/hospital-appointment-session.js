(function exposeHospitalAppointmentSession(root, factory) {
  const commonJs = typeof module === "object" && module.exports;
  const visits = commonJs ? require("./hospital-visit-queue") : root.RakshakHospitalVisitQueue;
  const workflow = commonJs ? require("./hospital-appointment-workflow") : root.RakshakHospitalAppointmentWorkflow;
  const api = factory(visits, workflow, root);
  if (commonJs) module.exports = api;
  else root.RakshakHospitalAppointmentSession = api;
}(typeof globalThis === "object" ? globalThis : this, (visits, workflow, root) => {
"use strict";

const HOSPITAL_ID = "demo-hospital-1";
const COORDINATOR_ID = "STAFF-COORDINATOR-01";
const SESSION_KEY = "rakshak.hospital-appointments.v1";
const PATIENT_REFERENCE = /^PAT-[A-Z0-9-]{3,8}$/i;
const VISIT_STATES = new Set(visits.VISIT_STATES);

const SLOT_DEFINITIONS = Object.freeze([
  Object.freeze({
    hospitalId: HOSPITAL_ID,
    service: "outpatient",
    slot: "slot-2026-12-29T09:00+05:45",
    capacity: 2,
    label: "Morning appointment · 29 Dec 2026 · 09:00 NPT"
  }),
  Object.freeze({
    hospitalId: HOSPITAL_ID,
    service: "outpatient",
    slot: "slot-2026-12-29T10:00+05:45",
    capacity: 3,
    label: "Late morning appointment · 29 Dec 2026 · 10:00 NPT"
  })
]);

function copy(value) {
  return JSON.parse(JSON.stringify(value));
}

function createInitialState() {
  const requests = [
    visits.createVisitRequest({
      id: "APT-001", hospitalId: HOSPITAL_ID, service: "outpatient",
      slot: SLOT_DEFINITIONS[0].slot, recipientId: "PAT-001"
    }),
    visits.createVisitRequest({
      id: "APT-002", hospitalId: HOSPITAL_ID, service: "outpatient",
      slot: SLOT_DEFINITIONS[0].slot, recipientId: "PAT-002"
    }),
    visits.updateVisitRequest(visits.createVisitRequest({
      id: "APT-003", hospitalId: HOSPITAL_ID, service: "outpatient",
      slot: SLOT_DEFINITIONS[1].slot, recipientId: "PAT-003"
    }), "confirmed")
  ];
  return { version: 1, requests, notificationRecords: [], nextVisitNumber: 4 };
}

function isValidState(value) {
  if (!value || value.version !== 1 || !Array.isArray(value.requests) ||
      !Array.isArray(value.notificationRecords) ||
      !Number.isSafeInteger(value.nextVisitNumber) || value.nextVisitNumber < 4) return false;

  const slots = new Set(SLOT_DEFINITIONS.map(slot => slot.slot));
  const ids = new Set();
  let highestNumber = 0;
  for (const request of value.requests) {
    if (!request || request.isSimulated !== true || request.hospitalId !== HOSPITAL_ID ||
        request.service !== "outpatient" || !slots.has(request.slot) ||
        typeof request.id !== "string" || !/^APT-\d{3,}$/.test(request.id) ||
        !PATIENT_REFERENCE.test(request.recipientId || "") ||
        !VISIT_STATES.has(request.status) || ids.has(request.id)) return false;
    ids.add(request.id);
    highestNumber = Math.max(highestNumber, Number(request.id.slice(4)));
  }
  if (value.nextVisitNumber <= highestNumber) return false;
  return value.notificationRecords.every(record =>
    record && record.plan && typeof record.plan.idempotencyKey === "string" &&
    typeof record.deliveryState === "string" &&
    Number.isSafeInteger(record.attempts) && Array.isArray(record.receipts)
  );
}

function getBrowserStorage() {
  try { return root.sessionStorage || null; }
  catch { return null; }
}

function createSession(options = {}) {
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    throw new TypeError("Session options must be an object");
  }
  const storage = Object.prototype.hasOwnProperty.call(options, "storage")
    ? options.storage : getBrowserStorage();
  const now = typeof options.now === "function" ? options.now : () => new Date().toISOString();
  let storageAvailable = Boolean(storage && typeof storage.getItem === "function" &&
    typeof storage.setItem === "function");

  function loadState() {
    if (!storageAvailable) return createInitialState();
    try {
      const raw = storage.getItem(SESSION_KEY);
      if (!raw) return createInitialState();
      const parsed = JSON.parse(raw);
      if (isValidState(parsed)) return copy(parsed);
      storage.removeItem?.(SESSION_KEY);
    } catch {
      storageAvailable = false;
    }
    return createInitialState();
  }

  let state = loadState();

  function persist() {
    if (!storageAvailable) return false;
    try {
      storage.setItem(SESSION_KEY, JSON.stringify(state));
      return true;
    } catch {
      storageAvailable = false;
      return false;
    }
  }

  function consentFor(recipients) {
    const consent = { [COORDINATOR_ID]: { in_app: true } };
    recipients.filter(Boolean).forEach(id => { consent[id] = { in_app: true }; });
    return consent;
  }

  function enqueue(notifications) {
    const result = workflow.enqueueAppointmentNotifications(state.notificationRecords, notifications);
    state.notificationRecords = result.records;
    return result;
  }

  function submitAppointmentRequest({ hospitalId = HOSPITAL_ID, service = "outpatient", slot, recipientId }) {
    const patientReference = typeof recipientId === "string" ? recipientId.trim() : "";
    if (!PATIENT_REFERENCE.test(patientReference)) {
      throw new TypeError("Enter a sample patient reference such as PAT-004.");
    }
    const id = "APT-" + String(state.nextVisitNumber).padStart(3, "0");
    const result = workflow.submitAppointmentRequest({
      id, hospitalId, service, slot, recipientId: patientReference,
      slotDefinitions: SLOT_DEFINITIONS, requests: state.requests
    });
    const alert = workflow.planAppointmentRequestAlert(result.request, {
      coordinatorRecipientId: COORDINATOR_ID,
      createdAt: now(),
      channels: ["in_app"],
      consentByRecipient: consentFor([COORDINATOR_ID])
    });
    const queued = enqueue([alert]);
    state.requests = result.requests;
    state.nextVisitNumber += 1;
    const persisted = persist();
    return { request: copy(result.request), queued: queued.queued, duplicates: queued.duplicates, persisted };
  }

  function confirmAppointments(selectedIds) {
    if (!Array.isArray(selectedIds) || selectedIds.length === 0) {
      throw new TypeError("Select at least one pending appointment.");
    }
    let updatedRequests = state.requests;
    const notifications = [];
    const groups = new Map();
    selectedIds.forEach(id => {
      const request = updatedRequests.find(item => item.id === id);
      if (!request) throw new Error("Selected appointment was not found.");
      const slot = SLOT_DEFINITIONS.find(item => item.slot === request.slot);
      if (!slot) throw new Error("The appointment slot is not available.");
      if (!groups.has(slot.slot)) groups.set(slot.slot, { slot, ids: [] });
      groups.get(slot.slot).ids.push(id);
    });
    groups.forEach(group => {
      const recipients = updatedRequests.filter(item => group.ids.includes(item.id)).map(item => item.recipientId);
      const result = workflow.confirmAppointmentBatch({
        slot: group.slot, requests: updatedRequests, selectedIds: group.ids,
        createdAt: now(), channels: ["in_app"], consentByRecipient: consentFor(recipients)
      });
      updatedRequests = result.requests;
      notifications.push(...result.notifications);
    });
    const queued = enqueue(notifications);
    state.requests = updatedRequests;
    const persisted = persist();
    return { requests: copy(state.requests), queued: queued.queued, duplicates: queued.duplicates, persisted };
  }

  function cancelAppointmentByPatient({ requestId, recipientId }) {
    const patientReference = typeof recipientId === "string" ? recipientId.trim() : "";
    if (!PATIENT_REFERENCE.test(patientReference)) {
      throw new TypeError("Enter the sample patient reference used for this request.");
    }
    const result = workflow.cancelAppointmentByPatient({
      hospitalId: HOSPITAL_ID, requestId, patientRecipientId: patientReference,
      coordinatorRecipientId: COORDINATOR_ID, requests: state.requests,
      createdAt: now(), channels: ["in_app"], consentByRecipient: consentFor([COORDINATOR_ID])
    });
    const queued = enqueue([result.notification]);
    state.requests = result.requests;
    const persisted = persist();
    return { request: copy(state.requests.find(item => item.id === requestId)), queued: queued.queued, persisted };
  }

  function cancelAppointmentByCoordinator(requestId) {
    const request = state.requests.find(item => item.id === requestId);
    const result = workflow.cancelAppointmentRequest({
      hospitalId: HOSPITAL_ID, requestId, requests: state.requests, createdAt: now(),
      channels: ["in_app"], consentByRecipient: consentFor([request?.recipientId])
    });
    const queued = enqueue([result.notification]);
    state.requests = result.requests;
    const persisted = persist();
    return { request: copy(state.requests.find(item => item.id === requestId)), queued: queued.queued, persisted };
  }

  function completeAppointment(requestId) {
    const request = state.requests.find(item => item.id === requestId);
    const result = workflow.completeAppointmentRequest({
      hospitalId: HOSPITAL_ID, requestId, requests: state.requests, createdAt: now(),
      channels: ["in_app"], consentByRecipient: consentFor([request?.recipientId])
    });
    const queued = enqueue([result.notification]);
    state.requests = result.requests;
    const persisted = persist();
    return { request: copy(state.requests.find(item => item.id === requestId)), queued: queued.queued, persisted };
  }

  return Object.freeze({
    HOSPITAL_ID,
    COORDINATOR_ID,
    SESSION_KEY,
    getAppointmentsForPatient(recipientId) {
      if (typeof recipientId !== "string" || !PATIENT_REFERENCE.test(recipientId.trim())) return [];
      const reference = recipientId.trim().toUpperCase();
      return state.requests.filter(request => request.recipientId.toUpperCase() === reference).map(copy);
    },
    getCoordinatorSummary() {
      return copy(workflow.getHospitalCoordinatorSummary(HOSPITAL_ID, state.requests, SLOT_DEFINITIONS));
    },
    getSlotDefinitions: () => copy(SLOT_DEFINITIONS),
    getSnapshot: () => copy(state),
    isSharedSessionAvailable: () => storageAvailable,
    submitAppointmentRequest,
    confirmAppointments,
    cancelAppointmentByPatient,
    cancelAppointmentByCoordinator,
    completeAppointment
  });
}

return Object.freeze({ createSession, HOSPITAL_ID, COORDINATOR_ID, SESSION_KEY });
}));