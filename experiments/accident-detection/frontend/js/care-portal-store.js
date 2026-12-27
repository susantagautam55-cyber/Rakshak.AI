(function exposeCarePortalStore(root, factory) {
  const api = factory(typeof module === "object" && module.exports
    ? require("../../../healthcare-ecosystem/provider-directory")
    : root.RakshakProviderDirectory);
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.RakshakCarePortalStore = api;
  }
}(typeof globalThis === "object" ? globalThis : this, (directory) => {
"use strict";

const MAX_AUDIT_ENTRIES = 20;
const MAX_REQUESTS = 20;
const MAX_TEXT_LENGTH = 200;
const MAX_HISTORY_ENTRIES = 50;

function filterRequests(requests, filters = {}) {
  if (!Array.isArray(requests)) throw new TypeError("Requests must be an array");
  if (!filters || typeof filters !== "object" || Array.isArray(filters) || ![Object.prototype, null].includes(Object.getPrototypeOf(filters))) throw new TypeError("Invalid request filters");
  const allowedFilters = new Set(["status", "type", "provider", "medicine", "search", "workload"]);
  if (Reflect.ownKeys(filters).some(key => typeof key !== "string" || !allowedFilters.has(key))) throw new TypeError("Unknown request filter");
  const statuses = ["pending", "approved", "declined", "cancelled", "completed"];
  const types = ["refill", "appointment"];
  if (filters.status !== undefined && filters.status !== "" && !statuses.includes(filters.status)) throw new TypeError("Invalid request status");
  if (filters.type !== undefined && filters.type !== "" && !types.includes(filters.type)) throw new TypeError("Invalid request type");
  if (filters.provider !== undefined && typeof filters.provider !== "string") throw new TypeError("Invalid request provider");
  if (filters.medicine !== undefined && filters.medicine !== "" && !["available", "unavailable", "notSelected"].includes(filters.medicine)) throw new TypeError("Invalid medicine filter");
  if (filters.search !== undefined && typeof filters.search !== "string") throw new TypeError("Invalid request search");
  if (filters.workload !== undefined && !["", "open", "closed"].includes(filters.workload)) throw new TypeError("Invalid workload filter");
  const search = (filters.search || "").trim().toLowerCase();
  return requests.filter(request =>
    (!filters.workload || (filters.workload === "open"
      ? ["pending", "approved"].includes(request.status)
      : ["declined", "cancelled", "completed"].includes(request.status))) &&
    (!search || [request.id, request.item, request.medicineName].some(value =>
      typeof value === "string" && value.toLowerCase().includes(search))) &&
    (!filters.status || request.status === filters.status) &&
    (!filters.type || request.type === filters.type) &&
    (!filters.provider || (filters.provider === "manual" ? !request.providerId : request.providerId === filters.provider)) &&
    (!filters.medicine || (request.type === "refill" && (request.medicineStatus || "notSelected") === filters.medicine))
  );
}

function getRequestNextStep(request) {
  const steps = {
    pending: "Awaiting simulated review",
    approved: "Awaiting simulated completion",
    declined: "Review declined; submit a new request if needed",
    cancelled: "Cancelled by patient",
    completed: "Simulation completed"
  };
  if (!request || !Object.hasOwn(steps, request.status)) throw new TypeError("Invalid request status");
  return steps[request.status];
}

function sortRequests(requests, order = "newest") {
  if (!Array.isArray(requests)) throw new TypeError("Requests must be an array");
  if (!["newest", "oldest", "recentlyUpdated"].includes(order)) throw new TypeError("Invalid request order");
  return requests.slice().sort((a, b) => {
    const field = order === "recentlyUpdated" ? "updatedAt" : "createdAt";
    const difference = Date.parse(a[field]) - Date.parse(b[field]);
    const tie = Number(a.id.slice(4)) - Number(b.id.slice(4));
    return (difference || tie) * (order === "oldest" ? 1 : -1);
  });
}

function getQueueCounts(requests) {
  if (!Array.isArray(requests)) throw new TypeError("Requests must be an array");
  const counts = { total: requests.length, pending: 0, approved: 0, declined: 0, cancelled: 0, completed: 0 };
  requests.forEach(request => {
    if (!Object.hasOwn(counts, request.status) || request.status === "total") throw new TypeError("Invalid request status");
    counts[request.status] += 1;
  });
  return counts;
}

function createCarePortalStore(now = () => new Date().toISOString()) {
  const state = {
    is_simulated: true,
    patient: {
      id: "patient-sample-01",
      name: "Aarav Sample (Fictional)",
      age: 29,
      bloodGroup: "O+",
      criticalAllergies: ["Penicillin (severe)"],
      medications: ["Cetirizine 10mg PRN"],
      visitNotes: "Routine follow-up; fictional sample record only.",
      emergencyContact: "Sample Contact (+000-000-0100)",
    },
    consent: {
      doctorAccess: false,
      responderAccess: false,
    },
    triageEvent: null,
    requests: [
      {
        id: "req-1",
        patientId: "patient-sample-01",
        type: "refill",
        item: "Sample prescription A",
        providerId: null,
        detail: "Sample area North",
        status: "pending",
        clinicianNote: "",
        createdAt: "2026-12-16T09:00:00.000Z",
        updatedAt: "2026-12-16T09:00:00.000Z",
      },
    ],
    auditLog: [],
    auditEntriesOmitted: 0,
    nextRequestNumber: 2,
  };

  const histories = new Map([["req-1", [{ action: "submitted", timestamp: state.requests[0].createdAt }]]]);

  const omittedHistoryCounts = new Map();

  function recordHistory(request, action) {
    const entries = histories.get(request.id) || [];
    entries.push({ action, timestamp: request.updatedAt });
    if (entries.length > MAX_HISTORY_ENTRIES) {
      entries.splice(1, 1);
      omittedHistoryCounts.set(request.id, (omittedHistoryCounts.get(request.id) || 0) + 1);
    }
    histories.set(request.id, entries);
  }

  function getRequestHistory(requestId, role) {
    if (role !== "patient" && role !== "doctor") throw new TypeError("Invalid history role");
    if (role === "doctor" && !state.consent.doctorAccess) {
      recordAudit("doctor", "VIEW_REQUEST_HISTORY_DENIED", false);
      return [];
    }
    if (!state.requests.some(request => request.id === requestId)) throw new TypeError("Unknown request");
    return (histories.get(requestId) || []).map(entry => ({ ...entry }));
  }

  function getRequestHistorySummary(requestId, role) {
    const entries = getRequestHistory(requestId, role);
    const actionCounts = {};
    entries.forEach(entry => { actionCounts[entry.action] = (actionCounts[entry.action] || 0) + 1; });
    return {
      accessAllowed: role !== "doctor" || state.consent.doctorAccess === true,
      entries,
      actionCounts,
      latestEntry: entries.length ? { ...entries[entries.length - 1] } : null,
      atCapacity: entries.length === MAX_HISTORY_ENTRIES,
      omittedCount: entries.length ? (omittedHistoryCounts.get(requestId) || 0) : 0,
      truncated: entries.length > 0 && omittedHistoryCounts.has(requestId),
    };
  }

  function recordAudit(actor, action, allowed, timestamp = now()) {
    state.auditLog.unshift({
      timestamp,
      actor,
      action,
      outcome: allowed ? "ALLOWED" : "DENIED",
    });
    if (state.auditLog.length > MAX_AUDIT_ENTRIES) {
      state.auditEntriesOmitted += state.auditLog.length - MAX_AUDIT_ENTRIES;
      state.auditLog.length = MAX_AUDIT_ENTRIES;
    }
  }

  function setConsent(updates, actorRole) {
    if (!updates || typeof updates !== "object" || Array.isArray(updates) || ![Object.prototype, null].includes(Object.getPrototypeOf(updates))) throw new TypeError("Invalid consent updates");
    for (const key of Reflect.ownKeys(updates)) {
      if (!["doctorAccess", "responderAccess"].includes(key) || typeof updates[key] !== "boolean") {
        throw new TypeError("Invalid consent updates");
      }
    }
    requirePatientPermission(actorRole, "SET_CONSENT");
    const changes = ["doctorAccess", "responderAccess"].filter(
      key => typeof updates?.[key] === "boolean" && updates[key] !== state.consent[key]
    );
    if (!changes.length) return { ...state.consent };
    const timestamp = now();
    changes.forEach(key => {
      state.consent[key] = updates[key];
      const role = key === "doctorAccess" ? "DOCTOR" : "RESPONDER";
      recordAudit("patient", `SET_${role}_CONSENT_${updates[key] ? "ON" : "OFF"}`, true, timestamp);
    });
    return { ...state.consent };
  }

  function recordAccessAttempt(role) {
    if (role !== "doctor" && role !== "responder") {
      throw new TypeError("Invalid access role");
    }
    const allowed = role === "doctor"
      ? state.consent.doctorAccess === true
      : state.consent.responderAccess === true;
    const action = role === "doctor" ? "VIEW_PATIENT_SUMMARY" : "VIEW_EMERGENCY_CARD";
    recordAudit(role, action, allowed);
    return allowed;
  }

  function requireDoctorPermission(role, action) {
    if (!["patient", "doctor", "responder"].includes(role)) {
      throw new TypeError("Valid actor role required");
    }
    if (role !== "doctor" || state.consent.doctorAccess !== true) {
      recordAudit(role, action + "_DENIED", false);
      throw new Error("Doctor role and patient consent are required.");
    }
  }

  function requirePatientPermission(role, action) {
    if (!["patient", "doctor", "responder"].includes(role)) {
      throw new TypeError("Valid actor role required");
    }
    if (role !== "patient") {
      recordAudit(role, action + "_DENIED", false);
      throw new Error("Patient role is required for this action.");
    }
  }

  function assertPatientOwnsRequest(request) {
    if (request.patientId !== state.patient.id) {
      recordAudit("patient", "REQUEST_OWNERSHIP_DENIED", false);
      throw new Error("Request does not belong to this patient.");
    }
  }

  function triggerSimulatedTriage(pattern = "staged_impact_like_pattern", actorRole) {
    const allowedPatterns = new Set([
      "staged_impact_like_pattern",
      "brief_impulse_with_continued_speed_pattern",
    ]);
    if (!allowedPatterns.has(pattern)) {
      throw new TypeError("Unsupported simulated triage pattern");
    }
    requirePatientPermission(actorRole, "TRIGGER_SIMULATED_TRIAGE");
    const timestamp = now();
    state.triageEvent = {
      is_simulated: true,
      automatedDispatch: false,
      pattern,
      createdAt: timestamp,
      dispatchNote: "Simulation only — no emergency services contacted.",
    };
    recordAudit("system", `SIMULATED_TRIAGE_${pattern.toUpperCase()}`, true, timestamp);
    return { ...state.triageEvent };
  }

  function clearSimulatedTriage(actorRole) {
    requirePatientPermission(actorRole, "CLEAR_SIMULATED_TRIAGE");
    if (!state.triageEvent) return;
    const timestamp = now();
    state.triageEvent = null;
    recordAudit("patient", "CLEAR_SIMULATED_TRIAGE", true, timestamp);
  }

  function submitRequest({ type, item, detail, providerId = null, medicineId = null }, actorRole) {
    requirePatientPermission(actorRole, "SUBMIT_REQUEST");
    if (type !== "refill" && type !== "appointment") {
      throw new TypeError("Request type must be refill or appointment");
    }
    if (typeof item !== "string" || typeof detail !== "string") {
      throw new TypeError("Request item and detail are required");
    }
    const trimmedItem = item.trim();
    const trimmedDetail = detail.trim();
    if (!trimmedItem || !trimmedDetail) {
      throw new TypeError("Request item and detail are required");
    }
    if (trimmedItem.length > MAX_TEXT_LENGTH || trimmedDetail.length > MAX_TEXT_LENGTH) {
      throw new TypeError(`Request item and detail must be ${MAX_TEXT_LENGTH} characters or fewer`);
    }
    const provider = providerId === null ? null : directory.getProvider(providerId);
    if (providerId !== null && (!provider || provider.name !== trimmedItem ||
        (provider.type === "pharmacy" ? "refill" : "appointment") !== type)) {
      throw new TypeError("Selected provider does not match the request.");
    }
    let medicine = null;
    if (medicineId !== null) {
      if (!provider || provider.type !== "pharmacy" || type !== "refill" || typeof medicineId !== "string") {
        throw new TypeError("Medicine selection requires a pharmacy refill.");
      }
      medicine = directory.listMedicineAvailability(provider.id).find(entry => entry.id === medicineId);
      if (!medicine) throw new TypeError("Unknown fictional medicine.");
    }
    if (state.requests.length >= MAX_REQUESTS) {
      throw new Error("Request limit reached for this preview session.");
    }
    const timestamp = now();
    const request = {
      id: `req-${state.nextRequestNumber++}`,
      patientId: state.patient.id,
      type,
      item: trimmedItem,
      providerId: provider ? provider.id : null,
      medicineId: medicine ? medicine.id : null,
      medicineName: medicine ? medicine.name : null,
      medicineStatus: medicine ? medicine.status : null,
      detail: trimmedDetail,
      status: "pending",
      clinicianNote: "",
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    state.requests.unshift(request);
    recordHistory(request, "submitted");
    recordAudit("patient", `SUBMIT_${type.toUpperCase()}`, true, timestamp);
    return { ...request };
  }

  function summarizeRequests(requests) {
    const counts = () => getQueueCounts([]);
    const byType = { appointment: counts(), refill: counts() };
    const byProvider = Object.create(null);
    const byMedicineAvailability = { available: 0, unavailable: 0, notSelected: 0 };
    const byProviderType = Object.create(null);
    requests.forEach((request) => {
      const type = byType[request.type];
      type.total += 1;
      type[request.status] += 1;
      const key = request.providerId || "manual";
      if (!byProvider[key]) byProvider[key] = counts();
      byProvider[key].total += 1;
      byProvider[key][request.status] += 1;
      if (!byProviderType[key]) byProviderType[key] = { appointment: counts(), refill: counts() };
      byProviderType[key][request.type].total += 1;
      byProviderType[key][request.type][request.status] += 1;
      if (request.type === "refill") {
        const status = request.medicineStatus || "notSelected";
        byMedicineAvailability[status] += 1;
      }
    });
    const refill = byType.refill;
    const refillWorkload = {
      awaitingReview: refill.pending,
      awaitingCompletion: refill.approved,
      closed: refill.declined + refill.cancelled + refill.completed,
    };
    return { byType, byProvider, byProviderType, byMedicineAvailability, appointments: getAppointmentSummary(requests), refillWorkload };
  }

  function getAuditSummary() {
    const retained = { allowed: 0, denied: 0, patient: 0, doctor: 0, responder: 0, system: 0 };
    const byActor = {
      patient: { allowed: 0, denied: 0 },
      doctor: { allowed: 0, denied: 0 },
      responder: { allowed: 0, denied: 0 },
      system: { allowed: 0, denied: 0 },
    };
    state.auditLog.forEach(entry => {
      const outcome = entry.outcome === "ALLOWED" ? "allowed" : "denied";
      retained[outcome] += 1;
      retained[entry.actor] += 1;
      byActor[entry.actor][outcome] += 1;
    });
    return {
      retained,
      byActor,
      omitted: state.auditEntriesOmitted,
      total: state.auditLog.length + state.auditEntriesOmitted,
      limit: MAX_AUDIT_ENTRIES,
    };
  }

  function getPatientView() {
    return {
      is_simulated: true,
      patient: {
        ...state.patient,
        criticalAllergies: [...state.patient.criticalAllergies],
        medications: [...state.patient.medications],
      },
      consent: { ...state.consent },
      triageEvent: state.triageEvent ? { ...state.triageEvent } : null,
      requestCapacity: { used: state.requests.length, limit: MAX_REQUESTS, remaining: MAX_REQUESTS - state.requests.length },
      requestSummary: summarizeRequests(state.requests),
      requests: state.requests.map((req) => ({ ...req })),
      auditLog: state.auditLog.map((entry) => ({ ...entry })),
      auditEntriesOmitted: state.auditEntriesOmitted,
      auditSummary: getAuditSummary(),
    };
  }

  function getDoctorView() {
    const allowed = state.consent.doctorAccess === true;
    return {
      is_simulated: true,
      accessAllowed: allowed,
      patientSummary: allowed
        ? {
            name: state.patient.name,
            age: state.patient.age,
            bloodGroup: state.patient.bloodGroup,
            criticalAllergies: [...state.patient.criticalAllergies],
            medications: [...state.patient.medications],
            visitNotes: state.patient.visitNotes,
          }
        : null,
      reason: allowed
        ? "Clinical summary visible (emergency contact masked)."
        : "Clinical record hidden: patient disabled doctor access consent.",
      requestSummary: allowed ? summarizeRequests(state.requests) : null,
      requests: allowed ? state.requests.map((req) => ({ ...req })) : [],
    };
  }

  function getProviderQueue(providerId, filters = {}, actorRole) {
    if (typeof providerId !== "string" || !providerId) throw new TypeError("Provider ID is required");
    if (providerId !== "manual" && !directory.getProvider(providerId)) throw new TypeError("Unknown provider");
    filterRequests([], filters);
    if (filters.provider !== undefined && filters.provider !== "" && filters.provider !== providerId) {
      throw new TypeError("Conflicting provider filter");
    }
    if (!["patient", "doctor", "responder"].includes(actorRole)) {
      throw new TypeError("Valid actor role required");
    }
    const accessAllowed = actorRole === "doctor" && state.consent.doctorAccess === true;
    recordAudit(actorRole, accessAllowed ? "VIEW_PROVIDER_QUEUE" : "VIEW_PROVIDER_QUEUE_DENIED", accessAllowed);
    if (!accessAllowed) return { accessAllowed: false, requests: [], counts: null };
    const view = getDoctorView();
    const requests = filterRequests(view.requests, { ...filters, provider: providerId });
    const counts = getQueueCounts(requests);
    const workloadByType = {};
    for (const type of ["appointment", "refill"]) {
      const typeCounts = getQueueCounts(requests.filter(request => request.type === type));
      workloadByType[type] = {
        open: typeCounts.pending + typeCounts.approved,
        closed: typeCounts.declined + typeCounts.cancelled + typeCounts.completed,
      };
    }
    return {
      accessAllowed: true,
      requests,
      counts,
      workloadByType,
      workload: {
        open: counts.pending + counts.approved,
        closed: counts.declined + counts.cancelled + counts.completed,
      },
    };
  }

  function getResponderView() {
    const allowed = state.consent.responderAccess === true;
    return {
      is_simulated: true,
      automatedDispatch: false,
      accessAllowed: allowed,
      triageEvent: state.triageEvent ? { ...state.triageEvent } : null,
      emergencyCard: allowed
        ? {
            bloodGroup: state.patient.bloodGroup,
            criticalAllergies: [...state.patient.criticalAllergies],
          }
        : null,
      reason: allowed
        ? "Minimal emergency card visible (name, medications, visit notes, and emergency contact masked)."
        : "Emergency card hidden: patient disabled responder access consent.",
    };
  }

  function updateRequestDetails(requestId, detail, actorRole) {
    requirePatientPermission(actorRole, "UPDATE_REQUEST");
    const target = state.requests.find((req) => req.id === requestId);
    if (!target) {
      throw new TypeError(`Unknown request: ${requestId}`);
    }
    assertPatientOwnsRequest(target);
    if (target.status !== "pending") {
      throw new Error("Only pending requests can be updated.");
    }
    if (typeof detail !== "string" || !detail.trim() || detail.trim().length > MAX_TEXT_LENGTH) {
      throw new TypeError(`Request details must contain 1 to ${MAX_TEXT_LENGTH} characters.`);
    }
    if (target.detail === detail.trim()) return { ...target };
    const timestamp = now();
    target.detail = detail.trim();
    target.updatedAt = timestamp;
    recordHistory(target, "updated");
    recordAudit("patient", `UPDATE_${target.type.toUpperCase()}_DETAILS`, true, timestamp);
    return { ...target };
  }

  function getAppointmentQueueSummary(providerId, filters = {}, actorRole) {
    const queue = getAppointmentQueue(providerId, filters, actorRole);
    if (!queue.accessAllowed) return { accessAllowed: false, summary: null };
    return { accessAllowed: true, summary: { counts: queue.counts, workload: queue.workload } };
  }

  function getPharmacyQueueSummary(providerId, filters = {}, actorRole) {
    const queue = getRefillQueue(providerId, filters, actorRole);
    if (!queue.accessAllowed) return { accessAllowed: false, summary: null };
    const availability = { available: 0, unavailable: 0, notSelected: 0 };
    queue.requests.forEach(request => {
      availability[request.medicineStatus || "notSelected"] += 1;
    });
    return { accessAllowed: true, summary: { counts: queue.counts, workload: queue.workload, availability } };
  }

  function getRefillQueue(providerId, filters = {}, actorRole) {
    if (!filters || typeof filters !== "object" || Array.isArray(filters)) throw new TypeError("Invalid request filters");
    if (providerId !== "manual") {
      const provider = directory.getProvider(providerId);
      if (!provider || provider.type !== "pharmacy") throw new TypeError("Pharmacy provider required");
    }
    return getProviderQueue(providerId, { ...filters, type: "refill" }, actorRole);
  }

  function getAppointmentQueue(providerId, filters = {}, actorRole) {
    if (!filters || typeof filters !== "object" || Array.isArray(filters)) throw new TypeError("Invalid request filters");
    if (providerId !== "manual") {
      const provider = directory.getProvider(providerId);
      if (!provider || provider.type === "pharmacy") throw new TypeError("Appointment provider required");
    }
    return getProviderQueue(providerId, { ...filters, type: "appointment" }, actorRole);
  }

  function getAppointmentSummary(requests) {
    if (!Array.isArray(requests)) throw new TypeError("Requests must be an array");
    const appointments = filterRequests(requests, { type: "appointment" });
    const counts = getQueueCounts(appointments);
    const byProvider = Object.create(null);
    appointments.forEach(request => {
      const key = request.providerId || "manual";
      if (!byProvider[key]) byProvider[key] = getQueueCounts([]);
      byProvider[key].total += 1;
      byProvider[key][request.status] += 1;
    });
    const workload = {
      awaitingReview: counts.pending,
      awaitingCompletion: counts.approved,
      closed: counts.declined + counts.cancelled + counts.completed,
    };
    return { counts, byProvider, workload };
  }

  function updateAppointmentTime(requestId, detail, actorRole) {
    requirePatientPermission(actorRole, "UPDATE_APPOINTMENT");
    const target = state.requests.find((req) => req.id === requestId);
    if (!target) throw new TypeError(`Unknown request: ${requestId}`);
    assertPatientOwnsRequest(target);
    if (target.type !== "appointment" || target.status !== "pending") throw new Error("Only pending appointments can be updated.");
    return updateRequestDetails(requestId, detail, actorRole);
  }

  function cancelRequest(requestId, actorRole) {
    requirePatientPermission(actorRole, "CANCEL_REQUEST");
    const target = state.requests.find((req) => req.id === requestId);
    if (!target) {
      throw new TypeError(`Unknown request: ${requestId}`);
    }
    assertPatientOwnsRequest(target);
    if (target.status !== "pending") {
      throw new Error("Only pending requests can be cancelled.");
    }
    const timestamp = now();
    target.status = "cancelled";
    target.updatedAt = timestamp;
    recordHistory(target, "cancelled");
    recordAudit("patient", `CANCEL_${target.type.toUpperCase()}`, true, timestamp);
    return { ...target };
  }

  function completeRequest(requestId, note = "", actorRole) {
    requireDoctorPermission(actorRole, "COMPLETE_REQUEST");
    const target = state.requests.find((req) => req.id === requestId);
    if (!target) throw new TypeError(`Unknown request: ${requestId}`);
    if (target.status !== "approved") throw new Error("Only approved requests can be completed.");
    if (typeof note !== "string" || note.trim().length > MAX_TEXT_LENGTH) {
      throw new TypeError(`Follow-up note must be ${MAX_TEXT_LENGTH} characters or fewer`);
    }
    const timestamp = now();
    target.status = "completed";
    target.followUpNote = note.trim();
    target.updatedAt = timestamp;
    target.completedAt = target.updatedAt;
    recordHistory(target, "completed");
    recordAudit("doctor", `COMPLETE_${target.type.toUpperCase()}`, true, timestamp);
    return { ...target };
  }

  function resolveRequest(requestId, decision, note = "", actorRole) {
    if (decision !== "approved" && decision !== "declined") {
      throw new TypeError("Decision must be approved or declined");
    }
    requireDoctorPermission(actorRole, "RESOLVE_" + decision.toUpperCase());
    const target = state.requests.find((req) => req.id === requestId);
    if (!target) {
      throw new TypeError(`Unknown request: ${requestId}`);
    }
    if (target.status !== "pending") {
      throw new Error("Request has already been reviewed.");
    }
    if (typeof note !== "string") throw new TypeError("Clinician note must be text");
    const trimmedNote = note.trim();
    if (trimmedNote.length > MAX_TEXT_LENGTH) {
      throw new TypeError(`Clinician note must be ${MAX_TEXT_LENGTH} characters or fewer`);
    }
    const timestamp = now();
    target.status = decision;
    target.clinicianNote = trimmedNote;
    target.updatedAt = timestamp;
    target.reviewedAt = target.updatedAt;
    recordHistory(target, decision);
    recordAudit("doctor", `${decision.toUpperCase()}_${target.type.toUpperCase()}`, true, timestamp);
    return { ...target };
  }

  return Object.freeze({
    cancelRequest,
    completeRequest,
    clearSimulatedTriage,
    getDoctorView,
    getProviderQueue,
    getAppointmentQueue,
    getAppointmentQueueSummary,
    getRefillQueue,
    getPharmacyQueueSummary,
    getRequestHistory,
    getRequestHistorySummary,
    getPatientView,
    getResponderView,
    recordAccessAttempt,
    resolveRequest,
    setConsent,
    submitRequest,
    triggerSimulatedTriage,
    updateAppointmentTime,
    updateRequestDetails,
  });
}

return Object.freeze({ createCarePortalStore, filterRequests, sortRequests, getQueueCounts, getRequestNextStep });
}));