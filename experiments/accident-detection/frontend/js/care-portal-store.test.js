"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { createCarePortalStore: createRawCarePortalStore, filterRequests, sortRequests } = require("./care-portal-store");

function createCarePortalStore(now) {
  const store = createRawCarePortalStore(now);
  return Object.freeze({
    ...store,
    setConsent: updates => store.setConsent(updates, "patient"),
    triggerSimulatedTriage: pattern => store.triggerSimulatedTriage(pattern, "patient"),
    clearSimulatedTriage: () => store.clearSimulatedTriage("patient"),
    submitRequest: request => store.submitRequest(request, "patient"),
    updateRequestDetails: (requestId, detail) => store.updateRequestDetails(requestId, detail, "patient"),
    updateAppointmentTime: (requestId, detail) => store.updateAppointmentTime(requestId, detail, "patient"),
    cancelRequest: requestId => store.cancelRequest(requestId, "patient")
  });
}

function createDoctorEnabledStore(now) {
  const store = createCarePortalStore(now);
  store.setConsent({ doctorAccess: true });
  return Object.freeze({
    ...store,
    resolveRequest: (requestId, decision, note = "") => store.resolveRequest(requestId, decision, note, "doctor"),
    completeRequest: (requestId, note = "") => store.completeRequest(requestId, note, "doctor"),
    getProviderQueue: (providerId, filters = {}) => store.getProviderQueue(providerId, filters, "doctor"),
    getAppointmentQueue: (providerId, filters = {}) => store.getAppointmentQueue(providerId, filters, "doctor"),
    getRefillQueue: (providerId, filters = {}) => store.getRefillQueue(providerId, filters, "doctor"),
    getAppointmentQueueSummary: (providerId, filters = {}) => store.getAppointmentQueueSummary(providerId, filters, "doctor"),
    getPharmacyQueueSummary: (providerId, filters = {}) => store.getPharmacyQueueSummary(providerId, filters, "doctor")
  });
}




test("patient-only request and consent actions reject other roles", () => {
  const store = createRawCarePortalStore();
  assert.throws(
    () => store.submitRequest({ type: "appointment", item: "Sample", detail: "Morning" }, "doctor"),
    /Patient role is required/
  );
  const request = store.submitRequest({ type: "appointment", item: "Sample", detail: "Morning" }, "patient");
  assert.equal(request.patientId, "patient-sample-01");

  assert.throws(() => store.updateRequestDetails(request.id, "Evening", "doctor"), /Patient role is required/);
  assert.throws(() => store.updateAppointmentTime(request.id, "Evening", "responder"), /Patient role is required/);
  assert.throws(() => store.cancelRequest(request.id, "responder"), /Patient role is required/);
  assert.throws(() => store.setConsent({ doctorAccess: true }, "doctor"), /Patient role is required/);
  assert.throws(() => store.triggerSimulatedTriage("staged_impact_like_pattern", "responder"), /Patient role is required/);
  assert.throws(() => store.clearSimulatedTriage("doctor"), /Patient role is required/);

  assert.equal(store.getPatientView().requests.find(item => item.id === request.id).status, "pending");
  assert.equal(store.getPatientView().consent.doctorAccess, false);
  assert.equal(store.getPatientView().triageEvent, null);
  assert.equal(store.getPatientView().auditLog.filter(entry => entry.outcome === "DENIED").length, 6);

  store.updateRequestDetails(request.id, "Evening", "patient");
  store.cancelRequest(request.id, "patient");
  assert.equal(store.getPatientView().requests.find(item => item.id === request.id).status, "cancelled");
});

test("only the clinician role with patient consent can review or complete requests", () => {
  const store = createCarePortalStore();
  store.setConsent({ doctorAccess: true });
  const request = store.submitRequest({ type: "appointment", item: "Sample", detail: "Morning" });

  assert.throws(() => store.resolveRequest(request.id, "approved", "", "patient"), /Doctor role and patient consent/);
  assert.throws(() => store.resolveRequest(request.id, "approved", "", "responder"), /Doctor role and patient consent/);
  assert.throws(() => store.resolveRequest(request.id, "approved"), /Valid actor role/);
  assert.equal(store.getPatientView().requests.find(item => item.id === request.id).status, "pending");

  const denied = store.getPatientView().auditLog.slice(0, 3);
  assert.deepEqual(denied.map(entry => [entry.actor, entry.outcome]), [
    ["responder", "DENIED"],
    ["patient", "DENIED"],
    ["patient", "ALLOWED"]
  ]);

  store.resolveRequest(request.id, "approved", "", "doctor");
  assert.equal(store.getPatientView().requests.find(item => item.id === request.id).status, "approved");
  assert.throws(() => store.completeRequest(request.id, "", "patient"), /Doctor role and patient consent/);
  store.completeRequest(request.id, "", "doctor");
  assert.equal(store.getPatientView().requests.find(item => item.id === request.id).status, "completed");
});

test("provider queues require the clinician role as well as consent", () => {
  const store = createCarePortalStore();
  store.setConsent({ doctorAccess: true });
  store.submitRequest({ type: "appointment", item: "Demo Valley Hospital", providerId: "demo-hospital-1", detail: "Morning" });

  assert.deepEqual(store.getProviderQueue("demo-hospital-1", {}, "patient"), {
    accessAllowed: false,
    requests: [],
    counts: null
  });
  assert.deepEqual(store.getAppointmentQueue("demo-hospital-1", {}, "responder"), {
    accessAllowed: false,
    requests: [],
    counts: null
  });
  assert.equal(store.getProviderQueue("demo-hospital-1", {}, "doctor").accessAllowed, true);
  assert.throws(() => store.getProviderQueue("demo-hospital-1"), /Valid actor role/);
});

test("clinician access is disabled by default and view reads do not create audit entries", () => {
  const store = createCarePortalStore();
  assert.equal(store.getPatientView().consent.doctorAccess, false);
  assert.equal(store.getDoctorView().accessAllowed, false);
  assert.equal(store.getDoctorView().patientSummary, null);
  assert.equal(store.getResponderView().accessAllowed, false);
  assert.equal(store.getPatientView().auditLog.length, 0);

  assert.equal(store.recordAccessAttempt("doctor"), false);
  store.getDoctorView();
  store.getDoctorView();
  assert.equal(store.getPatientView().auditLog.length, 1);

  store.setConsent({ doctorAccess: true });
  assert.equal(store.recordAccessAttempt("doctor"), true);
  store.getDoctorView();
  store.getDoctorView();
  const entries = store.getPatientView().auditLog;
  assert.equal(entries.filter(entry => entry.action === "VIEW_PATIENT_SUMMARY").length, 2);
  assert.equal(entries.filter(entry => entry.action === "VIEW_PATIENT_SUMMARY" && entry.outcome === "DENIED").length, 1);
  assert.throws(() => store.recordAccessAttempt("patient"), /Invalid access role/);
});

test("patient request appears in doctor queue after explicit consent and updates patient status when resolved", () => {
  const store = createDoctorEnabledStore(() => "2026-12-16T10:00:00.000Z");
  const created = store.submitRequest({
    type: "appointment",
    item: "Sample General Clinic",
    detail: "Tomorrow 10:00 AM",
  });
  assert.equal(created.status, "pending");

  const doctorBefore = store.getDoctorView();
  assert.equal(doctorBefore.accessAllowed, true);
  assert.equal(doctorBefore.requests[0].id, created.id);
  assert.equal(Object.hasOwn(doctorBefore.patientSummary, "emergencyContact"), false);

  store.resolveRequest(created.id, "approved", "Confirmed for sample slot.");
  const patientAfter = store.getPatientView();
  assert.equal(patientAfter.requests[0].status, "approved");
  assert.equal(patientAfter.requests[0].clinicianNote, "Confirmed for sample slot.");
  assert.equal(patientAfter.auditLog[0].action, "APPROVED_APPOINTMENT");
});

test("disabling doctor consent masks clinical summary and logs DENIED access", () => {
  const store = createCarePortalStore(() => "2026-12-16T10:00:00.000Z");
  store.setConsent({ doctorAccess: false });

  store.recordAccessAttempt("doctor");
  const doctorView = store.getDoctorView();
  assert.equal(doctorView.accessAllowed, false);
  assert.equal(doctorView.patientSummary, null);

  const patientView = store.getPatientView();
  assert.equal(patientView.auditLog[0].actor, "doctor");
  assert.equal(patientView.auditLog[0].outcome, "DENIED");
});

test("responder view is masked by default and exposes only bloodGroup and criticalAllergies when enabled", () => {
  const store = createCarePortalStore(() => "2026-12-16T10:00:00.000Z");

  store.recordAccessAttempt("responder");
  const deniedView = store.getResponderView();
  assert.equal(deniedView.accessAllowed, false);
  assert.equal(deniedView.emergencyCard, null);

  store.setConsent({ responderAccess: true });
  store.recordAccessAttempt("responder");
  const allowedView = store.getResponderView();
  assert.equal(allowedView.accessAllowed, true);
  assert.deepEqual(Object.keys(allowedView.emergencyCard).sort(), ["bloodGroup", "criticalAllergies"]);
  assert.equal(allowedView.emergencyCard.bloodGroup, "O+");
  assert.deepEqual(allowedView.emergencyCard.criticalAllergies, ["Penicillin (severe)"]);
  assert.equal(Object.hasOwn(allowedView.emergencyCard, "name"), false);
  assert.equal(Object.hasOwn(allowedView.emergencyCard, "medications"), false);
  assert.equal(Object.hasOwn(allowedView.emergencyCard, "visitNotes"), false);
  assert.equal(Object.hasOwn(allowedView.emergencyCard, "emergencyContact"), false);

  const patientView = store.getPatientView();
  assert.equal(patientView.auditLog[0].actor, "responder");
  assert.equal(patientView.auditLog[0].outcome, "ALLOWED");
  assert.equal(patientView.auditLog[2].actor, "responder");
  assert.equal(patientView.auditLog[2].outcome, "DENIED");
});

test("simulated triage handoff stays non-dispatch and respects responder consent", () => {
  const store = createCarePortalStore(() => "2026-12-16T10:00:00.000Z");
  const triage = store.triggerSimulatedTriage("staged_impact_like_pattern");
  assert.equal(triage.is_simulated, true);
  assert.equal(triage.automatedDispatch, false);

  const responderMasked = store.getResponderView();
  assert.equal(responderMasked.automatedDispatch, false);
  assert.equal(responderMasked.triageEvent.pattern, "staged_impact_like_pattern");
  assert.equal(responderMasked.accessAllowed, false);
  assert.equal(responderMasked.emergencyCard, null);

  store.setConsent({ responderAccess: true });
  const responderAllowed = store.getResponderView();
  assert.equal(responderAllowed.accessAllowed, true);
  assert.equal(responderAllowed.triageEvent.pattern, "staged_impact_like_pattern");
  assert.equal(responderAllowed.emergencyCard.bloodGroup, "O+");

  store.clearSimulatedTriage();
  assert.equal(store.getResponderView().triageEvent, null);
});

test("rejects invalid request types, unknown request IDs, and unsupported triage patterns", () => {
  const store = createDoctorEnabledStore();
  assert.throws(
    () => store.submitRequest({ type: "emergency", item: "x", detail: "y" }),
    /refill or appointment/,
  );
  assert.throws(
    () => store.resolveRequest("req-999", "approved"),
    /Unknown request/,
  );
  assert.throws(
    () => store.triggerSimulatedTriage("live_crash"),
    /Unsupported simulated triage pattern/,
  );
});
test("a reviewed request cannot be resolved again", () => {
  const store = createDoctorEnabledStore(() => "2026-12-16T10:00:00.000Z");
  const request = store.submitRequest({ type: "appointment", item: "Sample Clinic", detail: "Sample time" });
  store.resolveRequest(request.id, "approved", "First decision");
  assert.throws(() => store.resolveRequest(request.id, "declined", "Second decision"), /already been reviewed/);
  const result = store.getPatientView().requests.find(item => item.id === request.id);
  assert.equal(result.status, "approved");
  assert.equal(result.clinicianNote, "First decision");
});

test("request capacity does not discard existing requests", () => {
  const store = createCarePortalStore();
  for (let i = 0; i < 19; i += 1) {
    store.submitRequest({ type: "appointment", item: "Sample Clinic", detail: String(i) });
  }
  const before = store.getPatientView().requests;
  assert.equal(before.length, 20);
  assert.throws(() => store.submitRequest({ type: "refill", item: "Sample", detail: "Sample area" }), /Request limit reached/);
  assert.deepEqual(store.getPatientView().requests, before);
});


test("directory selections retain a matching provider ID", () => {
  const store = createDoctorEnabledStore();
  const request = store.submitRequest({
    type: "refill",
    item: "Demo Community Pharmacy",
    detail: "Sample refill",
    providerId: "demo-pharmacy-1",
  });
  assert.equal(request.providerId, "demo-pharmacy-1");
  assert.equal(store.getDoctorView().requests[0].providerId, "demo-pharmacy-1");
  assert.equal(store.getPatientView().requests[0].providerId, "demo-pharmacy-1");
});

test("invalid provider selections do not create requests", () => {
  const store = createCarePortalStore();
  const before = store.getPatientView().requests;
  for (const providerId of ["unknown", "demo-pharmacy-1", "demo-hospital-1"]) {
    assert.throws(() => store.submitRequest({
      type: "appointment",
      item: "Different clinic",
      detail: "Sample time",
      providerId,
    }), /Selected provider does not match/);
  }
  assert.deepEqual(store.getPatientView().requests, before);
  const manual = store.submitRequest({ type: "appointment", item: "Manual clinic", detail: "Sample time" });
  assert.equal(manual.providerId, null);
});

test("review notes are trimmed and bounded before a decision is saved", () => {
  const store = createDoctorEnabledStore();
  const request = store.submitRequest({ type: "appointment", item: "Sample Clinic", detail: "Sample time" });
  assert.throws(() => store.resolveRequest(request.id, "approved", "x".repeat(201)), /200 characters/);
  assert.equal(store.getPatientView().requests.find(item => item.id === request.id).status, "pending");
  const reviewed = store.resolveRequest(request.id, "declined", "  Please choose another time.  ");
  assert.equal(reviewed.clinicianNote, "Please choose another time.");
  assert.equal(store.getPatientView().requests.find(item => item.id === request.id).clinicianNote, reviewed.clinicianNote);
});

test("review notes may be omitted", () => {
  const store = createDoctorEnabledStore();
  const request = store.submitRequest({ type: "refill", item: "Sample refill", detail: "Sample area" });
  assert.equal(store.resolveRequest(request.id, "approved").clinicianNote, "");
});

test("patients can cancel pending requests without removing their history", () => {
  const store = createDoctorEnabledStore(() => "2026-12-20T10:00:00.000Z");
  const request = store.submitRequest({ type: "appointment", item: "Sample Clinic", detail: "Sample time" });
  const cancelled = store.cancelRequest(request.id);
  assert.equal(cancelled.status, "cancelled");
  assert.equal(store.getPatientView().requests.find(item => item.id === request.id).status, "cancelled");
  assert.equal(store.getDoctorView().requests.find(item => item.id === request.id).status, "cancelled");
  assert.throws(() => store.resolveRequest(request.id, "approved"), /already been reviewed/);
  assert.throws(() => store.cancelRequest(request.id), /Only pending/);
  assert.throws(() => store.cancelRequest("unknown"), /Unknown request/);
});

test("reviewed requests cannot be cancelled", () => {
  const store = createDoctorEnabledStore();
  const request = store.submitRequest({ type: "refill", item: "Sample", detail: "Sample area" });
  store.resolveRequest(request.id, "declined");
  assert.throws(() => store.cancelRequest(request.id), /Only pending/);
});

test("pending appointments can update preferred time", () => {
  const store = createDoctorEnabledStore(() => "2026-12-20T10:00:00.000Z");
  const request = store.submitRequest({ type: "appointment", item: "Sample Clinic", detail: "Morning" });
  const updated = store.updateAppointmentTime(request.id, "  Afternoon  ");
  assert.equal(updated.detail, "Afternoon");
  assert.equal(updated.status, "pending");
  assert.equal(store.getDoctorView().requests.find(item => item.id === request.id).detail, "Afternoon");
  assert.ok(store.getPatientView().auditLog.some(entry => entry.action === "UPDATE_APPOINTMENT_DETAILS"));
});

test("appointment updates reject invalid details and non-pending or refill requests", () => {
  const store = createCarePortalStore();
  const appointment = store.submitRequest({ type: "appointment", item: "Sample Clinic", detail: "Morning" });
  const refill = store.submitRequest({ type: "refill", item: "Sample", detail: "Area" });
  assert.throws(() => store.updateAppointmentTime(appointment.id, " "), /1 to 200/);
  assert.throws(() => store.updateAppointmentTime(appointment.id, "x".repeat(201)), /1 to 200/);
  assert.throws(() => store.updateAppointmentTime(refill.id, "Afternoon"), /Only pending appointments/);
  store.cancelRequest(appointment.id);
  assert.throws(() => store.updateAppointmentTime(appointment.id, "Afternoon"), /Only pending appointments/);
  assert.throws(() => store.updateAppointmentTime("unknown", "Afternoon"), /Unknown request/);
});

test("pending refill details can be updated without changing the provider or status", () => {
  const store = createDoctorEnabledStore();
  const request = store.submitRequest({ type: "refill", item: "Sample", detail: "North" });
  const updated = store.updateRequestDetails(request.id, " South ");
  assert.equal(updated.detail, "South");
  assert.equal(updated.status, "pending");
  assert.equal(updated.item, request.item);
  assert.equal(store.getDoctorView().requests.find(item => item.id === request.id).detail, "South");
  assert.ok(store.getPatientView().auditLog.some(entry => entry.action === "UPDATE_REFILL_DETAILS"));
});

test("request detail edits reject invalid values and resolved requests", () => {
  const store = createDoctorEnabledStore();
  const request = store.submitRequest({ type: "refill", item: "Sample", detail: "North" });
  assert.throws(() => store.updateRequestDetails(request.id, ""), /1 to 200/);
  assert.throws(() => store.updateRequestDetails(request.id, "x".repeat(201)), /1 to 200/);
  assert.throws(() => store.updateRequestDetails("unknown", "South"), /Unknown request/);
  store.resolveRequest(request.id, "approved");
  assert.throws(() => store.updateRequestDetails(request.id, "South"), /Only pending requests/);
});

test("approved requests can be completed manually and remain visible to both roles", () => {
  for (const type of ["appointment", "refill"]) {
    const store = createDoctorEnabledStore(() => "2026-12-20T10:00:00.000Z");
    const request = store.submitRequest({ type, item: "Sample", detail: "Sample detail" });
    assert.throws(() => store.completeRequest(request.id), /Only approved/);
    store.resolveRequest(request.id, "approved", "Reviewed");
    const completed = store.completeRequest(request.id, "  Simulation finished  ");
    assert.equal(completed.status, "completed");
    assert.equal(completed.followUpNote, "Simulation finished");
    assert.equal(completed.clinicianNote, "Reviewed");
    assert.equal(store.getPatientView().requests.find(item => item.id === request.id).status, "completed");
    assert.equal(store.getDoctorView().requests.find(item => item.id === request.id).followUpNote, "Simulation finished");
    assert.throws(() => store.completeRequest(request.id), /Only approved/);
    assert.throws(() => store.cancelRequest(request.id), /Only pending/);
    assert.ok(store.getPatientView().auditLog.some(entry => entry.action === `COMPLETE_${type.toUpperCase()}`));
  }
});

test("completion respects consent, note limits and request state", () => {
  const store = createDoctorEnabledStore();
  const request = store.submitRequest({ type: "refill", item: "Sample", detail: "Area" });
  store.resolveRequest(request.id, "approved");
  assert.throws(() => store.completeRequest(request.id, "x".repeat(201)), /200 characters/);
  assert.throws(() => store.completeRequest("unknown"), /Unknown request/);
  store.setConsent({ doctorAccess: false });
  assert.throws(() => store.completeRequest(request.id), /Doctor role and patient consent/);
  assert.equal(store.getPatientView().auditLog[0].outcome, "DENIED");
  assert.equal(store.getPatientView().requests.find(item => item.id === request.id).status, "approved");
  store.setConsent({ doctorAccess: true });
  assert.equal(store.completeRequest(request.id).followUpNote, "");
});

test("declined and cancelled requests cannot be completed", () => {
  const store = createDoctorEnabledStore();
  const first = store.submitRequest({ type: "appointment", item: "Sample", detail: "Time" });
  const second = store.submitRequest({ type: "refill", item: "Sample", detail: "Area" });
  store.resolveRequest(first.id, "declined");
  store.cancelRequest(second.id);
  assert.throws(() => store.completeRequest(first.id), /Only approved/);
  assert.throws(() => store.completeRequest(second.id), /Only approved/);
});

test("queue breakdown groups requests by type and provider without exposing hidden data", () => {
  const store = createDoctorEnabledStore();
  const appointment = store.submitRequest({ type: "appointment", item: "Demo Valley Hospital", detail: "Morning", providerId: "demo-hospital-1" });
  const refill = store.submitRequest({ type: "refill", item: "Sample", detail: "Area" });
  store.resolveRequest(appointment.id, "approved");
  store.completeRequest(appointment.id);
  store.cancelRequest(refill.id);
  const summary = store.getPatientView().requestSummary;
  assert.equal(summary.byType.appointment.total, 1);
  assert.equal(summary.byType.appointment.completed, 1);
  assert.equal(summary.byType.refill.total, 2);
  assert.equal(summary.byType.refill.cancelled, 1);
  assert.equal(summary.byProvider["demo-hospital-1"].completed, 1);
  assert.equal(summary.byProvider.manual.total, 2);
  assert.deepEqual(store.getDoctorView().requestSummary, summary);
  summary.byType.appointment.total = 99;
  assert.equal(store.getPatientView().requestSummary.byType.appointment.total, 1);
  store.setConsent({ doctorAccess: false });
  assert.equal(store.getDoctorView().requestSummary, null);
  assert.equal(store.getPatientView().requestSummary.byType.appointment.total, 1);
});

test("request timelines preserve lifecycle order and return independent copies", () => {
  const store = createDoctorEnabledStore(() => "2026-12-20T10:00:00.000Z");
  const request = store.submitRequest({ type: "appointment", item: "Sample", detail: "Morning" });
  store.updateRequestDetails(request.id, "Afternoon");
  store.resolveRequest(request.id, "approved");
  store.completeRequest(request.id);
  const history = store.getRequestHistory(request.id, "patient");
  assert.deepEqual(history.map(entry => entry.action), ["submitted", "updated", "approved", "completed"]);
  assert.deepEqual(store.getRequestHistory(request.id, "doctor"), history);
  history[0].action = "changed";
  assert.equal(store.getRequestHistory(request.id, "patient")[0].action, "submitted");
  store.setConsent({ doctorAccess: false });
  assert.deepEqual(store.getRequestHistory(request.id, "doctor"), []);
  assert.equal(store.getRequestHistory(request.id, "patient").length, 4);
  assert.throws(() => store.getRequestHistory(request.id, "responder"), /Invalid history role/);
  assert.throws(() => store.getRequestHistory("unknown", "patient"), /Unknown request/);
});

test("request timelines include cancellation and decline", () => {
  const store = createDoctorEnabledStore();
  const first = store.submitRequest({ type: "refill", item: "Sample", detail: "Area" });
  const second = store.submitRequest({ type: "appointment", item: "Sample", detail: "Time" });
  store.cancelRequest(first.id);
  store.resolveRequest(second.id, "declined");
  assert.deepEqual(store.getRequestHistory(first.id, "patient").map(entry => entry.action), ["submitted", "cancelled"]);
  assert.deepEqual(store.getRequestHistory(second.id, "patient").map(entry => entry.action), ["submitted", "declined"]);
});

test("request timelines retain the submission and most recent updates", () => {
  const store = createCarePortalStore();
  const request = store.submitRequest({ type: "appointment", item: "Sample", detail: "Initial" });
  for (let i = 0; i < 60; i += 1) store.updateRequestDetails(request.id, `Update ${i}`);
  const history = store.getRequestHistory(request.id, "patient");
  assert.equal(history.length, 50);
  assert.equal(history[0].action, "submitted");
  assert.equal(history[49].action, "updated");
  assert.equal(store.getPatientView().requests.find(item => item.id === request.id).detail, "Update 59");
});

test("unchanged request details do not create timeline entries", () => {
  let tick = 0;
  const store = createCarePortalStore(() => String(++tick));
  const request = store.submitRequest({ type: "appointment", item: "Sample", detail: "Morning" });
  const history = store.getRequestHistory(request.id, "patient");
  const updated = store.updateRequestDetails(request.id, "  Morning  ");
  assert.equal(updated.updatedAt, request.updatedAt);
  assert.deepEqual(store.getRequestHistory(request.id, "patient"), history);
  assert.equal(tick, 1);
});

test("unchanged consent does not create audit entries", () => {
  const store = createCarePortalStore();
  store.setConsent({ doctorAccess: false, responderAccess: false });
  assert.equal(store.getPatientView().auditLog.length, 0);
  store.setConsent({ doctorAccess: true, responderAccess: true });
  const entries = store.getPatientView().auditLog;
  assert.equal(entries.length, 2);
  store.setConsent({ doctorAccess: true, responderAccess: true });
  assert.deepEqual(store.getPatientView().auditLog, entries);
});

test("clearing an inactive simulation does not create audit entries", () => {
  const store = createCarePortalStore();
  store.clearSimulatedTriage();
  assert.equal(store.getPatientView().auditLog.length, 0);
  store.triggerSimulatedTriage();
  store.clearSimulatedTriage();
  const entries = store.getPatientView().auditLog;
  store.clearSimulatedTriage();
  assert.deepEqual(store.getPatientView().auditLog, entries);
  assert.equal(store.getPatientView().triageEvent, null);
});

test("both synthetic handoff patterns remain simulation only", () => {
  const store = createCarePortalStore();
  for (const pattern of ["staged_impact_like_pattern", "brief_impulse_with_continued_speed_pattern"]) {
    const event = store.triggerSimulatedTriage(pattern);
    assert.equal(event.pattern, pattern);
    assert.equal(event.is_simulated, true);
    assert.equal(event.automatedDispatch, false);
    assert.equal(store.getResponderView().triageEvent.pattern, pattern);
  }
  const previous = store.getPatientView().triageEvent;
  assert.throws(() => store.triggerSimulatedTriage("unknown"), /Unsupported/);
  assert.deepEqual(store.getPatientView().triageEvent, previous);
});

test("invalid review notes leave the request unchanged", () => {
  const store = createDoctorEnabledStore();
  const request = store.submitRequest({ type: "appointment", item: "Sample", detail: "Morning" });
  const history = store.getRequestHistory(request.id, "patient");
  for (const note of [null, 12, {}, []]) {
    assert.throws(() => store.resolveRequest(request.id, "approved", note), /must be text/);
  }
  assert.equal(store.getPatientView().requests.find(item => item.id === request.id).status, "pending");
  assert.deepEqual(store.getRequestHistory(request.id, "patient"), history);
});

test("sample request uses the manual provider bucket", () => {
  const store = createCarePortalStore();
  assert.equal(store.getPatientView().requests[0].providerId, null);
  assert.equal(store.getPatientView().requestSummary.byProvider.manual.total, 1);
});

test("completion preserves the original review timestamp", () => {
  let tick = 0;
  const store = createDoctorEnabledStore(() => String(++tick));
  const request = store.submitRequest({ type: "appointment", item: "Sample", detail: "Morning" });
  const reviewed = store.resolveRequest(request.id, "approved", "Reviewed");
  const completed = store.completeRequest(request.id, "Finished");
  assert.equal(completed.reviewedAt, reviewed.updatedAt);
  assert.equal(completed.completedAt, completed.updatedAt);
  assert.notEqual(completed.reviewedAt, completed.completedAt);
  assert.equal(store.getPatientView().requests.find(item => item.id === request.id).reviewedAt, reviewed.updatedAt);
});

test("request ordering is deterministic and does not mutate the queue", () => {
  const { sortRequests } = require("./care-portal-store");
  const requests = [
    { id: "req-2", createdAt: "2026-12-20T10:00:00.000Z" },
    { id: "req-1", createdAt: "2026-12-19T10:00:00.000Z" },
    { id: "req-3", createdAt: "2026-12-20T10:00:00.000Z" },
  ];
  const original = requests.map(request => ({ ...request }));
  assert.deepEqual(sortRequests(requests).map(request => request.id), ["req-3", "req-2", "req-1"]);
  assert.deepEqual(sortRequests(requests, "oldest").map(request => request.id), ["req-1", "req-2", "req-3"]);
  assert.deepEqual(requests, original);
  assert.throws(() => sortRequests(requests, "unknown"), /Invalid request order/);
});

test("queue filters combine and preserve the original requests", () => {
  const { filterRequests } = require("./care-portal-store");
  const requests = [
    { id: "req-1", status: "pending", type: "refill", providerId: null },
    { id: "req-2", status: "approved", type: "appointment", providerId: "demo-hospital-1" },
    { id: "req-3", status: "pending", type: "appointment", providerId: "demo-hospital-1" },
  ];
  assert.deepEqual(filterRequests(requests, { status: "pending", type: "appointment", provider: "demo-hospital-1" }).map(r => r.id), ["req-3"]);
  assert.deepEqual(filterRequests(requests, { provider: "manual" }).map(r => r.id), ["req-1"]);
  assert.deepEqual(filterRequests(requests, { status: "completed" }), []);
  assert.equal(requests.length, 3);
});

test("failed timestamp creation does not partially change a request", () => {
  let fail = false;
  const store = createDoctorEnabledStore(() => {
    if (fail) throw new Error("Clock unavailable");
    return "2026-12-20T10:00:00.000Z";
  });
  const request = store.submitRequest({ type: "appointment", item: "Sample", detail: "Morning" });
  const history = store.getRequestHistory(request.id, "patient");
  fail = true;
  assert.throws(() => store.updateRequestDetails(request.id, "Afternoon"), /Clock unavailable/);
  assert.throws(() => store.cancelRequest(request.id), /Clock unavailable/);
  assert.throws(() => store.resolveRequest(request.id, "approved"), /Clock unavailable/);
  assert.deepEqual(store.getPatientView().requests.find(r => r.id === request.id), request);
  assert.deepEqual(store.getRequestHistory(request.id, "patient"), history);
});

test("request transitions use one timestamp for history and audit", () => {
  let tick = 0;
  const store = createDoctorEnabledStore(() => {
    tick += 1;
    return new Date(1760000000000 + tick * 1000).toISOString();
  });
  const request = store.submitRequest({ type: "appointment", item: "Sample", detail: "Morning" });
  const updated = store.updateRequestDetails(request.id, "Afternoon");
  const approved = store.resolveRequest(request.id, "approved");
  const completed = store.completeRequest(request.id);
  const view = store.getPatientView();
  const history = store.getRequestHistory(request.id, "patient");
  assert.equal(tick, 5);
  assert.deepEqual(history.map(entry => entry.timestamp), [request, updated, approved, completed].map(entry => entry.updatedAt));
  assert.deepEqual(
    view.auditLog.slice(0, history.length).map(entry => entry.timestamp),
    history.map(entry => entry.timestamp).reverse()
  );
});

test("consent changes are atomic when the clock fails", () => {
  const store = createCarePortalStore(() => { throw new Error("Clock unavailable"); });
  const before = store.getPatientView();
  assert.throws(() => store.setConsent({ doctorAccess: false, responderAccess: true }), /Clock unavailable/);
  assert.deepEqual(store.getPatientView().consent, before.consent);
  assert.deepEqual(store.getPatientView().auditLog, before.auditLog);
});

test("consent changes share a timestamp and unchanged values do not use the clock", () => {
  let tick = 0;
  const store = createCarePortalStore(() => String(++tick));
  store.setConsent({ doctorAccess: false, responderAccess: false });
  assert.equal(tick, 0);
  store.setConsent({ doctorAccess: true, responderAccess: true });
  const audit = store.getPatientView().auditLog;
  assert.equal(tick, 1);
  assert.equal(audit.length, 2);
  assert.equal(audit[0].timestamp, audit[1].timestamp);
});

test("timeline reports truncation only after an intermediate event is removed", () => {
  const store = createCarePortalStore(() => "2026-12-16T10:00:00.000Z");
  const request = store.submitRequest({ type: "appointment", item: "Sample Clinic", detail: "Initial" });
  for (let i = 0; i < 49; i += 1) store.updateRequestDetails(request.id, "Update " + i);
  const full = store.getRequestHistorySummary(request.id, "patient");
  assert.equal(full.entries.length, 50);
  assert.equal(full.atCapacity, true);
  assert.equal(full.truncated, false);
  store.updateRequestDetails(request.id, "Final");
  const truncated = store.getRequestHistorySummary(request.id, "patient");
  assert.equal(truncated.entries.length, 50);
  assert.equal(truncated.truncated, true);
  assert.equal(truncated.entries[0].action, "submitted");
  assert.equal(truncated.entries.at(-1).action, "updated");
  truncated.entries[0].action = "changed";
  assert.equal(store.getRequestHistorySummary(request.id, "patient").entries[0].action, "submitted");
  store.setConsent({ doctorAccess: false });
  const denied = store.getRequestHistorySummary(request.id, "doctor");
  assert.deepEqual(denied.entries, []);
  assert.equal(denied.truncated, false);
  assert.equal(denied.atCapacity, false);
});

test("preview capacity counts all requests including terminal states", () => {
  const store = createCarePortalStore();
  assert.deepEqual(store.getPatientView().requestCapacity, { used: 1, limit: 20, remaining: 19 });
  store.cancelRequest("req-1");
  assert.deepEqual(store.getPatientView().requestCapacity, { used: 1, limit: 20, remaining: 19 });
  const capacity = store.getPatientView().requestCapacity;
  capacity.remaining = 999;
  assert.equal(store.getPatientView().requestCapacity.remaining, 19);
  for (let i = 0; i < 19; i += 1) {
    store.submitRequest({ type: "refill", item: "Sample", detail: String(i) });
  }
  assert.deepEqual(store.getPatientView().requestCapacity, { used: 20, limit: 20, remaining: 0 });
  assert.throws(() => store.submitRequest({ type: "refill", item: "Sample", detail: "Extra" }), /Request limit reached/);
});

test("queue counts match filtered records without changing the source", () => {
  const { filterRequests, getQueueCounts, sortRequests } = require("./care-portal-store");
  const store = createDoctorEnabledStore();
  const request = store.submitRequest({ type: "appointment", item: "Sample Clinic", detail: "Sample time" });
  store.resolveRequest(request.id, "approved");
  const original = store.getPatientView().requests;
  const filtered = filterRequests(original, { status: "approved", type: "appointment" });
  assert.deepEqual(getQueueCounts(filtered), { total: 1, pending: 0, approved: 1, declined: 0, cancelled: 0, completed: 0 });
  assert.equal(getQueueCounts(original).total, 2);
  assert.equal(getQueueCounts([]).total, 0);
  assert.deepEqual(store.getPatientView().requests, original);
  assert.throws(() => getQueueCounts([{ status: "total" }]), /Invalid request status/);
  assert.throws(() => filterRequests(original, { status: "unknown" }), /Invalid request status/);
  assert.throws(() => filterRequests(original, { type: "unknown" }), /Invalid request type/);
  assert.throws(() => filterRequests(null), /Requests must be an array/);
  assert.throws(() => sortRequests(null), /Requests must be an array/);
});

test("role tabs reference their panels and support keyboard navigation", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const frontend = path.resolve(__dirname, "..");
  const html = fs.readFileSync(path.join(frontend, "care-portal.html"), "utf8");
  const script = fs.readFileSync(path.join(__dirname, "care-portal.js"), "utf8");
  for (const role of ["patient", "doctor", "responder"]) {
    assert.ok(html.includes('id="tab-' + role + '" aria-controls="panel-' + role + '"'));
    assert.ok(html.includes('id="panel-' + role + '" aria-labelledby="tab-' + role + '"'));
  }
  for (const key of ["ArrowRight", "ArrowLeft", "Home", "End"]) assert.ok(script.includes('"' + key + '"'));
});

test("audit retention reports omitted events without exposing mutable records", () => {
  const store = createCarePortalStore(() => "2026-12-16T10:00:00.000Z");
  for (let i = 0; i < 20; i += 1) store.recordAccessAttempt("responder");
  let view = store.getPatientView();
  assert.equal(view.auditLog.length, 20);
  assert.equal(view.auditEntriesOmitted, 0);
  store.recordAccessAttempt("doctor");
  store.recordAccessAttempt("doctor");
  view = store.getPatientView();
  assert.equal(view.auditLog.length, 20);
  assert.equal(view.auditEntriesOmitted, 2);
  assert.equal(view.auditLog[0].actor, "doctor");
  view.auditLog[0].actor = "changed";
  assert.equal(store.getPatientView().auditLog[0].actor, "doctor");
});

test("provider-linked requests preserve directory identity through review", () => {
  const store = createDoctorEnabledStore(() => "2026-12-16T10:00:00.000Z");
  const request = store.submitRequest({
    type: "refill",
    item: "Demo Community Pharmacy",
    detail: "Fictional refill request",
    providerId: "demo-pharmacy-1"
  });
  store.resolveRequest(request.id, "approved");
  store.completeRequest(request.id);
  const patient = store.getPatientView().requests.find(entry => entry.id === request.id);
  const doctor = store.getDoctorView().requests.find(entry => entry.id === request.id);
  assert.equal(patient.providerId, "demo-pharmacy-1");
  assert.equal(doctor.providerId, patient.providerId);
  assert.equal(doctor.status, "completed");
  store.setConsent({ doctorAccess: false });
  assert.deepEqual(store.getDoctorView().requests, []);
});

test("pharmacy catalog availability does not automatically approve a refill", () => {
  const directory = require("../../../healthcare-ecosystem/provider-directory");
  const summary = directory.getPharmacySummary("demo-pharmacy-1");
  const store = createDoctorEnabledStore();
  const request = store.submitRequest({
    type: "refill",
    item: summary.provider.name,
    providerId: summary.provider.id,
    detail: "Fictional request"
  });
  assert.equal(request.status, "pending");
  assert.equal(directory.getPharmacySummary(summary.provider.id).available, summary.available);
  assert.throws(() => store.completeRequest(request.id), /Only approved requests/);
  store.resolveRequest(request.id, "declined");
  assert.equal(store.getPatientView().requests.find(item => item.id === request.id).status, "declined");
  assert.equal(directory.getPharmacySummary(summary.provider.id).available, summary.available);
});

test("provider selection reset control is connected to the portal", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const html = fs.readFileSync(path.join(__dirname, "../care-portal.html"), "utf8");
  const script = fs.readFileSync(path.join(__dirname, "care-portal.js"), "utf8");
  assert.ok(html.includes('id="clear-provider-selection"'));
  assert.ok(script.includes('clearProviderSelection.addEventListener("click"'));
  assert.ok(script.includes("clearProviderSelection.disabled = false"));
});

test("fictional medicine context stays attached without approving or changing stock", () => {
  const store = createDoctorEnabledStore();
  const request = store.submitRequest({
    type: "refill", item: "Demo Community Pharmacy", providerId: "demo-pharmacy-1",
    medicineId: "demo-medicine-2", detail: "Fictional refill"
  });
  assert.equal(request.medicineName, "Sample Medicine B");
  assert.equal(request.medicineStatus, "unavailable");
  assert.equal(request.status, "pending");
  request.medicineName = "Changed";
  assert.equal(store.getPatientView().requests[0].medicineName, "Sample Medicine B");
  assert.equal(store.getDoctorView().requests[0].medicineStatus, "unavailable");
  store.resolveRequest(request.id, "declined");
  assert.equal(store.getPatientView().requests[0].medicineStatus, "unavailable");
});

test("medicine selection requires a matching pharmacy and known catalog item", () => {
  const store = createCarePortalStore();
  const base = { type: "refill", item: "Demo Community Pharmacy", providerId: "demo-pharmacy-1", detail: "Sample" };
  assert.throws(() => store.submitRequest({ ...base, medicineId: "missing" }), /Unknown fictional medicine/);
  assert.throws(() => store.submitRequest({ type: "refill", item: "Manual", detail: "Sample", medicineId: "demo-medicine-1" }), /requires a pharmacy/);
  assert.throws(() => store.submitRequest({ type: "appointment", item: "Demo Valley Hospital", providerId: "demo-hospital-1", detail: "Sample", medicineId: "demo-medicine-1" }), /requires a pharmacy/);
  const request = store.submitRequest({ ...base, medicineId: "demo-medicine-1" });
  assert.equal(request.id, "req-2");
  assert.equal(request.medicineStatus, "available");
  assert.equal(request.status, "pending");
});

test("queue breakdown counts refill catalog snapshots separately from approval", () => {
  const store = createDoctorEnabledStore();
  const base = { type: "refill", item: "Demo Community Pharmacy", providerId: "demo-pharmacy-1", detail: "Sample" };
  const available = store.submitRequest({ ...base, medicineId: "demo-medicine-1" });
  store.submitRequest({ ...base, medicineId: "demo-medicine-2" });
  store.submitRequest(base);
  store.resolveRequest(available.id, "declined");
  const patient = store.getPatientView().requestSummary;
  const doctor = store.getDoctorView().requestSummary;
  assert.deepEqual(patient.byMedicineAvailability, { available: 1, unavailable: 1, notSelected: 2 });
  assert.deepEqual(doctor.byMedicineAvailability, patient.byMedicineAvailability);
  assert.equal(patient.byType.refill.declined, 1);
  store.setConsent({ doctorAccess: false });
  assert.equal(store.getDoctorView().requestSummary, null);
});

test("catalog snapshot filters combine with provider and status", () => {
  const store = createDoctorEnabledStore();
  const base = { type: "refill", item: "Demo Community Pharmacy", providerId: "demo-pharmacy-1", detail: "Sample" };
  const available = store.submitRequest({ ...base, medicineId: "demo-medicine-1" });
  store.submitRequest({ ...base, medicineId: "demo-medicine-2" });
  store.submitRequest(base);
  store.resolveRequest(available.id, "approved");
  const { filterRequests } = require("./care-portal-store");
  const requests = store.getPatientView().requests;
  assert.deepEqual(filterRequests(requests, { medicine: "available", status: "approved" }).map(item => item.id), [available.id]);
  assert.equal(filterRequests(requests, { medicine: "unavailable", provider: "demo-pharmacy-1" }).length, 1);
  assert.equal(filterRequests(requests, { medicine: "notSelected", type: "refill" }).length, 2);
  assert.deepEqual(filterRequests(requests, { medicine: "available", type: "appointment" }), []);
  assert.throws(() => filterRequests(requests, { medicine: "unknown" }), /Invalid medicine filter/);
});

test("request next steps reflect lifecycle without changing state", () => {
  const { getRequestNextStep } = require("./care-portal-store");
  const store = createDoctorEnabledStore();
  const request = store.submitRequest({ type: "appointment", item: "Sample", detail: "Sample time" });
  assert.equal(getRequestNextStep(request), "Awaiting simulated review");
  const approved = store.resolveRequest(request.id, "approved");
  assert.equal(getRequestNextStep(approved), "Awaiting simulated completion");
  const completed = store.completeRequest(request.id);
  assert.equal(getRequestNextStep(completed), "Simulation completed");
  assert.equal(getRequestNextStep({ status: "cancelled" }), "Cancelled by patient");
  assert.equal(getRequestNextStep({ status: "declined" }), "Review declined; submit a new request if needed");
  assert.throws(() => getRequestNextStep({ status: "unknown" }), /Invalid request status/);
});

test("provider queues combine filters and respect doctor consent", () => {
  const store = createDoctorEnabledStore();
  const base = { type: "refill", item: "Demo Community Pharmacy", providerId: "demo-pharmacy-1", detail: "Sample" };
  const first = store.submitRequest(base);
  store.submitRequest(base);
  store.resolveRequest(first.id, "approved");
  const queue = store.getProviderQueue("demo-pharmacy-1", { status: "approved" });
  assert.equal(queue.accessAllowed, true);
  assert.deepEqual(queue.requests.map(request => request.id), [first.id]);
  assert.equal(queue.counts.approved, 1);
  assert.equal(queue.counts.total, 1);
  queue.requests[0].status = "declined";
  assert.equal(store.getProviderQueue("demo-pharmacy-1", { status: "approved" }).counts.total, 1);
  assert.equal(store.getProviderQueue("manual").counts.total, 1);
  assert.throws(() => store.getProviderQueue("missing"), /Unknown provider/);
  assert.throws(() => store.getProviderQueue(""), /Provider ID/);
  store.setConsent({ doctorAccess: false });
  assert.deepEqual(store.getProviderQueue("demo-pharmacy-1"), { accessAllowed: false, requests: [], counts: null });
});

test("appointment time edits preserve provider and cannot change reviewed requests", () => {
  const store = createDoctorEnabledStore();
  const request = store.submitRequest({
    type: "appointment", item: "Demo Valley Hospital", providerId: "demo-hospital-1", detail: "Morning"
  });
  const updated = store.updateAppointmentTime(request.id, "Afternoon");
  assert.equal(updated.detail, "Afternoon");
  assert.equal(updated.providerId, request.providerId);
  assert.equal(updated.status, "pending");
  assert.equal(store.getRequestHistory(request.id, "patient").at(-1).action, "updated");
  store.resolveRequest(request.id, "approved");
  assert.throws(() => store.updateAppointmentTime(request.id, "Evening"), /Only pending appointments/);
  assert.throws(() => store.updateAppointmentTime("req-1", "Evening"), /Only pending appointments/);
  assert.equal(store.getPatientView().requests.find(entry => entry.id === request.id).detail, "Afternoon");
});

test("appointment queues exclude refills and reject pharmacy providers", () => {
  const store = createDoctorEnabledStore();
  const appointment = store.submitRequest({ type: "appointment", item: "Demo Valley Hospital", providerId: "demo-hospital-1", detail: "Morning" });
  store.submitRequest({ type: "appointment", item: "Manual clinic", detail: "Afternoon" });
  const queue = store.getAppointmentQueue("demo-hospital-1", { status: "pending" });
  assert.deepEqual(queue.requests.map(request => request.id), [appointment.id]);
  assert.equal(queue.counts.pending, 1);
  assert.equal(store.getAppointmentQueue("manual").counts.total, 1);
  assert.throws(() => store.getAppointmentQueue("demo-pharmacy-1"), /Appointment provider/);
  store.setConsent({ doctorAccess: false });
  assert.deepEqual(store.getAppointmentQueue("demo-hospital-1"), { accessAllowed: false, requests: [], counts: null });
});

test("appointment summary separates providers and lifecycle states", () => {
  const store = createDoctorEnabledStore();
  const a = store.submitRequest({ type: "appointment", item: "Demo Valley Hospital", providerId: "demo-hospital-1", detail: "Morning" });
  store.submitRequest({ type: "appointment", item: "Manual clinic", detail: "Afternoon" });
  store.resolveRequest(a.id, "approved");
  const summary = store.getPatientView().requestSummary.appointments;
  assert.equal(summary.counts.total, 2);
  assert.equal(summary.counts.approved, 1);
  assert.equal(summary.byProvider["demo-hospital-1"].approved, 1);
  assert.equal(summary.byProvider.manual.pending, 1);
  assert.deepEqual(store.getDoctorView().requestSummary.appointments, summary);
  store.setConsent({ doctorAccess: false });
  assert.equal(store.getDoctorView().requestSummary, null);
});

test("appointment queue ignores conflicting type filters and preserves status filters", () => {
  const store = createDoctorEnabledStore();
  const request = store.submitRequest({ type: "appointment", item: "Demo General Clinician", providerId: "demo-clinician-1", detail: "Morning" });
  store.resolveRequest(request.id, "approved");
  const queue = store.getAppointmentQueue("demo-clinician-1", { type: "refill", status: "approved" });
  assert.equal(queue.counts.total, 1);
  assert.equal(queue.requests[0].id, request.id);
  assert.equal(store.getAppointmentQueue("demo-clinician-1", { status: "pending" }).counts.total, 0);
  assert.throws(() => store.getAppointmentQueue("demo-clinician-1", { status: "invalid" }), /Invalid request status/);
});

test("appointment breakdown follows cancellation and completion", () => {
  const store = createDoctorEnabledStore();
  const first = store.submitRequest({ type: "appointment", item: "Manual A", detail: "Morning" });
  const second = store.submitRequest({ type: "appointment", item: "Manual B", detail: "Evening" });
  store.cancelRequest(first.id);
  store.resolveRequest(second.id, "approved");
  store.completeRequest(second.id);
  const summary = store.getPatientView().requestSummary.appointments;
  assert.equal(summary.counts.total, 2);
  assert.equal(summary.counts.cancelled, 1);
  assert.equal(summary.counts.completed, 1);
  assert.equal(summary.byProvider.manual.cancelled, 1);
  assert.equal(summary.byProvider.manual.completed, 1);
  summary.byProvider.manual.completed = 99;
  assert.equal(store.getPatientView().requestSummary.appointments.byProvider.manual.completed, 1);
});

test("appointment queue rejects malformed filters", () => {
  const store = createDoctorEnabledStore();
  for (const filters of [null, [], "pending", 1]) {
    assert.throws(() => store.getAppointmentQueue("demo-hospital-1", filters), /Invalid request filters/);
  }
  assert.equal(store.getAppointmentQueue("demo-hospital-1").counts.total, 0);
});

test("appointment workload separates open and closed requests", () => {
  const store = createDoctorEnabledStore();
  const requests = Array.from({ length: 4 }, (_, index) =>
    store.submitRequest({ type: "appointment", item: `Sample ${index}`, detail: "Morning" })
  );
  store.resolveRequest(requests[1].id, "approved");
  store.resolveRequest(requests[2].id, "declined");
  store.cancelRequest(requests[3].id);
  const summary = store.getPatientView().requestSummary.appointments;
  assert.deepEqual(summary.workload, { awaitingReview: 1, awaitingCompletion: 1, closed: 2 });
  assert.equal(summary.counts.total, 4);
  summary.workload.closed = 0;
  assert.equal(store.getPatientView().requestSummary.appointments.workload.closed, 2);
});

test("refill workload includes the initial sample and tracks review", () => {
  const store = createDoctorEnabledStore();
  const initial = store.getPatientView().requestSummary.refillWorkload;
  assert.deepEqual(initial, { awaitingReview: 1, awaitingCompletion: 0, closed: 0 });
  store.resolveRequest("req-1", "approved");
  assert.deepEqual(store.getPatientView().requestSummary.refillWorkload, { awaitingReview: 0, awaitingCompletion: 1, closed: 0 });
  store.completeRequest("req-1");
  assert.deepEqual(store.getDoctorView().requestSummary.refillWorkload, { awaitingReview: 0, awaitingCompletion: 0, closed: 1 });
  store.setConsent({ doctorAccess: false });
  assert.equal(store.getDoctorView().requestSummary, null);
});

test("provider workload reflects open and closed requests", () => {
  const store = createDoctorEnabledStore();
  const first = store.submitRequest({ type: "appointment", item: "Demo Valley Hospital", providerId: "demo-hospital-1", detail: "Morning" });
  const second = store.submitRequest({ type: "appointment", item: "Demo Valley Hospital", providerId: "demo-hospital-1", detail: "Afternoon" });
  store.resolveRequest(first.id, "approved");
  store.cancelRequest(second.id);
  const queue = store.getProviderQueue("demo-hospital-1");
  assert.deepEqual(queue.workload, { open: 1, closed: 1 });
  assert.deepEqual(store.getProviderQueue("demo-hospital-1", { status: "cancelled" }).workload, { open: 0, closed: 1 });
  store.completeRequest(first.id);
  assert.deepEqual(store.getProviderQueue("demo-hospital-1").workload, { open: 0, closed: 2 });
  store.setConsent({ doctorAccess: false });
  assert.equal(store.getProviderQueue("demo-hospital-1").counts, null);
});

test("provider summaries separate request types", () => {
  const store = createDoctorEnabledStore();
  store.submitRequest({ type: "appointment", item: "Demo Valley Hospital", providerId: "demo-hospital-1", detail: "Morning" });
  const summary = store.getPatientView().requestSummary;
  assert.equal(summary.byProviderType.manual.refill.pending, 1);
  assert.equal(summary.byProviderType["demo-hospital-1"].appointment.pending, 1);
  assert.equal(summary.byProviderType["demo-hospital-1"].refill.total, 0);
  const queue = store.getProviderQueue("demo-hospital-1");
  assert.deepEqual(queue.workloadByType.appointment, { open: 1, closed: 0 });
  assert.deepEqual(queue.workloadByType.refill, { open: 0, closed: 0 });
  assert.deepEqual(store.getProviderQueue("demo-hospital-1", { status: "completed" }).workloadByType.appointment, { open: 0, closed: 0 });
  summary.byProviderType.manual.refill.pending = 99;
  assert.equal(store.getPatientView().requestSummary.byProviderType.manual.refill.pending, 1);
});

test("pharmacy refill queue respects provider and consent", () => {
  const store = createDoctorEnabledStore();
  store.submitRequest({ type: "refill", item: "Demo Community Pharmacy", providerId: "demo-pharmacy-1", medicineId: "demo-medicine-1", detail: "Sample refill" });
  assert.equal(store.getRefillQueue("demo-pharmacy-1").counts.pending, 1);
  assert.equal(store.getRefillQueue("manual").counts.pending, 1);
  assert.equal(store.getRefillQueue("demo-pharmacy-1", { medicine: "unavailable" }).counts.total, 0);
  assert.throws(() => store.getRefillQueue("demo-hospital-1"), /Pharmacy provider/);
  store.setConsent({ doctorAccess: false });
  assert.deepEqual(store.getRefillQueue("demo-pharmacy-1"), { accessAllowed: false, requests: [], counts: null });
});

test("pharmacy queue summary follows medicine filters and consent", () => {
  const store = createDoctorEnabledStore();
  for (const medicineId of ["demo-medicine-1", "demo-medicine-2"]) {
    store.submitRequest({ type: "refill", item: "Demo Community Pharmacy", providerId: "demo-pharmacy-1", medicineId, detail: "Sample" });
  }
  const result = store.getPharmacyQueueSummary("demo-pharmacy-1");
  assert.deepEqual(result.summary.availability, { available: 1, unavailable: 1, notSelected: 0 });
  assert.equal(result.summary.workload.open, 2);
  assert.equal(store.getPharmacyQueueSummary("demo-pharmacy-1", { medicine: "available" }).summary.counts.total, 1);
  result.summary.availability.available = 99;
  assert.equal(store.getPharmacyQueueSummary("demo-pharmacy-1").summary.availability.available, 1);
  store.setConsent({ doctorAccess: false });
  assert.deepEqual(store.getPharmacyQueueSummary("demo-pharmacy-1"), { accessAllowed: false, summary: null });
});

test("appointment queue summary follows filters and consent", () => {
  const store = createDoctorEnabledStore();
  const request = store.submitRequest({ type: "appointment", item: "Demo Valley Hospital", providerId: "demo-hospital-1", detail: "Morning" });
  store.resolveRequest(request.id, "approved");
  const result = store.getAppointmentQueueSummary("demo-hospital-1", { status: "approved" });
  assert.equal(result.summary.counts.approved, 1);
  assert.deepEqual(result.summary.workload, { open: 1, closed: 0 });
  assert.equal(store.getAppointmentQueueSummary("demo-hospital-1", { status: "pending" }).summary.counts.total, 0);
  assert.throws(() => store.getAppointmentQueueSummary("demo-pharmacy-1"), /Appointment provider/);
  store.setConsent({ doctorAccess: false });
  assert.deepEqual(store.getAppointmentQueueSummary("demo-hospital-1"), { accessAllowed: false, summary: null });
});

test("directory medicine search respects the selected availability", () => {
  const directory = require("../../../healthcare-ecosystem/provider-directory");
  assert.equal(directory.listProviders({ query: "Sample Medicine A", medicineStatus: "unavailable" }).length, 0);
  assert.equal(directory.listProviders({ query: "Sample Medicine A", medicineStatus: "available" }).length, 1);
  assert.equal(directory.listProviders({ query: "Sample Medicine B", medicineStatus: "unavailable" }).length, 1);
  assert.equal(directory.listProviders({ query: "Sample Medicine B", medicineStatus: "available" }).length, 0);
  assert.equal(directory.listProviders({ query: "Community Pharmacy", medicineStatus: "available" }).length, 1);
});

test("request search combines ID, item and existing filters", () => {
  const store = createDoctorEnabledStore();
  const request = store.submitRequest({ type: "refill", item: "Demo Community Pharmacy", providerId: "demo-pharmacy-1", medicineId: "demo-medicine-1", detail: "Private detail" });
  const requests = store.getPatientView().requests;
  assert.equal(filterRequests(requests, { search: "  SAMPLE MEDICINE A " }).length, 1);
  assert.equal(filterRequests(requests, { search: request.id, status: "pending" }).length, 1);
  assert.equal(filterRequests(requests, { search: request.id, status: "completed" }).length, 0);
  assert.equal(filterRequests(requests, { search: "Private detail" }).length, 0);
  assert.throws(() => filterRequests(requests, { search: 42 }), /Invalid request search/);
  assert.equal(store.getProviderQueue("demo-pharmacy-1", { search: "Medicine A" }).counts.total, 1);
});

test("queue filters reject malformed falsy values", () => {
  const requests = createCarePortalStore().getPatientView().requests;
  for (const key of ["status", "type", "provider", "medicine", "search"]) {
    for (const value of [null, false, 0, [], {}]) {
      assert.throws(() => filterRequests(requests, { [key]: value }), TypeError);
    }
    assert.equal(filterRequests(requests, { [key]: "" }).length, requests.length);
  }
});

test("workload filters group request lifecycle states", () => {
  const store = createDoctorEnabledStore();
  const a = store.submitRequest({ type: "appointment", item: "Sample", detail: "Morning" });
  const b = store.submitRequest({ type: "appointment", item: "Sample", detail: "Afternoon" });
  store.resolveRequest(a.id, "approved");
  store.cancelRequest(b.id);
  const requests = store.getPatientView().requests;
  assert.equal(filterRequests(requests, { workload: "open", type: "appointment" }).length, 1);
  assert.equal(filterRequests(requests, { workload: "closed", type: "appointment" }).length, 1);
  assert.equal(filterRequests(requests, { workload: "closed", type: "refill" }).length, 0);
  assert.throws(() => filterRequests(requests, { workload: false }), /Invalid workload/);
  store.completeRequest(a.id);
  assert.equal(filterRequests(store.getPatientView().requests, { workload: "closed" }).length, 2);
});

test("invalid consent updates do not partially change access", () => {
  const store = createCarePortalStore();
  assert.equal(store.getDoctorView().accessAllowed, false);
  assert.equal(store.getResponderView().accessAllowed, false);
  store.setConsent({ doctorAccess: true });
  for (const updates of [null, [], "off", { doctorAccess: false, responderAccess: 1 }, { unknown: true }]) {
    assert.throws(() => store.setConsent(updates), /Invalid consent updates/);
    assert.equal(store.getDoctorView().accessAllowed, true);
    assert.equal(store.getResponderView().accessAllowed, false);
  }
  store.setConsent({ doctorAccess: false, responderAccess: true });
  assert.equal(store.getDoctorView().accessAllowed, false);
  assert.equal(store.getResponderView().accessAllowed, true);
});

test("directory locations combine with provider and medicine filters", () => {
  const directory = require("../../../healthcare-ecosystem/provider-directory");
  const locations = directory.listProviderLocations();
  assert.deepEqual(locations, ["Demo Ridge", "Demo Valley"]);
  locations.push("Other");
  assert.equal(directory.listProviderLocations().length, 2);
  assert.equal(directory.listProviders({ location: "Demo Valley" }).length, 2);
  assert.equal(directory.listProviders({ location: "Demo Ridge", medicineStatus: "available" }).length, 1);
  assert.equal(directory.listProviders({ location: "Demo Valley", medicineStatus: "available" }).length, 0);
  for (const filters of [null, [], false, "all"]) {
    assert.throws(() => directory.listProviders(filters), /Invalid provider filters/);
  }
});

test("directory summaries reflect the filtered results", () => {
  const directory = require("../../../healthcare-ecosystem/provider-directory");
  const summary = directory.getDirectorySummary({ location: "Demo Ridge", medicineStatus: "available" });
  assert.equal(summary.total, 1);
  assert.deepEqual(summary.byType, { hospital: 0, clinician: 0, pharmacy: 1 });
  assert.equal(summary.byLocation["Demo Ridge"], 1);
  summary.byType.pharmacy = 99;
  assert.equal(directory.getDirectorySummary({ location: "Demo Ridge" }).byType.pharmacy, 1);
  assert.equal(directory.getDirectorySummary({ query: "no match" }).total, 0);
});

test("recently updated sorting differs from submission order", () => {
  let time = 0;
  const store = createCarePortalStore(() => new Date(1800000000000 + time++ * 1000).toISOString());
  const first = store.submitRequest({ type: "appointment", item: "First", detail: "Morning" });
  const second = store.submitRequest({ type: "appointment", item: "Second", detail: "Afternoon" });
  store.updateRequestDetails(first.id, "Evening");
  const requests = store.getPatientView().requests;
  assert.equal(sortRequests(requests, "newest")[0].id, second.id);
  assert.equal(sortRequests(requests, "recentlyUpdated")[0].id, first.id);
  assert.equal(sortRequests(requests, "oldest")[0].id, "req-1");
  assert.equal(requests[0].id, second.id);
  assert.throws(() => sortRequests(requests, "invalid"), /Invalid request order/);
});


test("simulated triage and clearing share their audit timestamps", () => {
  let tick = 0;
  const store = createCarePortalStore(() => new Date(1800000000000 + tick++ * 1000).toISOString());
  const event = store.triggerSimulatedTriage();
  const view = store.getPatientView();
  assert.equal(view.auditLog[0].timestamp, event.createdAt);
  store.clearSimulatedTriage();
  const cleared = store.getPatientView();
  assert.equal(cleared.triageEvent, null);
  assert.equal(cleared.auditLog[0].action, "CLEAR_SIMULATED_TRIAGE");
  assert.notEqual(cleared.auditLog[0].timestamp, event.createdAt);
  store.clearSimulatedTriage();
  assert.equal(store.getPatientView().auditLog.length, cleared.auditLog.length);
});

test("appointment provider summaries include independent status counts", () => {
  const store = createDoctorEnabledStore();
  const a = store.submitRequest({ type: "appointment", item: "Demo Valley Hospital", providerId: "demo-hospital-1", detail: "Morning" });
  store.submitRequest({ type: "appointment", item: "Demo General Clinician", providerId: "demo-clinician-1", detail: "Afternoon" });
  store.resolveRequest(a.id, "approved");
  const summary = store.getPatientView().requestSummary.appointments;
  assert.equal(summary.counts.total, 2);
  assert.equal(summary.byProvider["demo-hospital-1"].approved, 1);
  assert.equal(summary.byProvider["demo-clinician-1"].pending, 1);
  summary.byProvider["demo-hospital-1"].approved = 99;
  assert.equal(store.getPatientView().requestSummary.appointments.byProvider["demo-hospital-1"].approved, 1);
});


test("invalid queue filters do not record a patient view", () => {
  const store = createDoctorEnabledStore();
  const before = store.getPatientView().auditLog.length;
  assert.throws(() => store.getProviderQueue("demo-hospital-1", { status: "invalid" }), /Invalid request status/);
  assert.equal(store.getPatientView().auditLog.length, before);
  store.setConsent({ doctorAccess: false });
  assert.throws(() => store.getProviderQueue("demo-hospital-1", { workload: false }), /Invalid workload/);
  const denied = store.getProviderQueue("demo-hospital-1");
  assert.deepEqual(denied, { accessAllowed: false, requests: [], counts: null });
});

test("queue filters cannot override the selected provider or request type", () => {
  const store = createDoctorEnabledStore();
  store.submitRequest({ type: "appointment", item: "Demo Valley Hospital", providerId: "demo-hospital-1", detail: "Morning" });
  store.submitRequest({ type: "refill", item: "Demo Community Pharmacy", providerId: "demo-pharmacy-1", detail: "Sample" });
  assert.throws(() => store.getAppointmentQueue("demo-hospital-1", { provider: "demo-pharmacy-1", type: "refill" }), /Conflicting provider filter/);
  const queue = store.getAppointmentQueue("demo-hospital-1");
  assert.equal(queue.counts.total, 1);
  assert.equal(queue.requests[0].providerId, "demo-hospital-1");
  assert.equal(queue.requests[0].type, "appointment");
  assert.deepEqual(queue.workloadByType.refill, { open: 0, closed: 0 });
});


test("request lifecycle rejects changes after a terminal state", () => {
  const store = createDoctorEnabledStore();
  const request = store.submitRequest({ type: "appointment", item: "Sample", detail: "Morning" });
  store.resolveRequest(request.id, "approved", "Reviewed");
  store.completeRequest(request.id, "Finished");
  const before = store.getRequestHistory(request.id, "patient");
  assert.deepEqual(before.map(entry => entry.action), ["submitted", "approved", "completed"]);
  assert.throws(() => store.cancelRequest(request.id), /Only pending/);
  assert.throws(() => store.updateRequestDetails(request.id, "Evening"), /Only pending/);
  assert.throws(() => store.resolveRequest(request.id, "declined"), /already been reviewed/);
  assert.throws(() => store.completeRequest(request.id), /Only approved/);
  assert.deepEqual(store.getRequestHistory(request.id, "patient"), before);
});

test("invalid review and completion notes leave request state unchanged", () => {
  const store = createDoctorEnabledStore();
  const request = store.submitRequest({ type: "refill", item: "Sample", detail: "Details" });
  assert.throws(() => store.resolveRequest(request.id, "approved", "x".repeat(201)), /Clinician note/);
  assert.equal(store.getPatientView().requests.find(entry => entry.id === request.id).status, "pending");
  store.resolveRequest(request.id, "approved");
  assert.throws(() => store.completeRequest(request.id, 123), /Follow-up note/);
  assert.equal(store.getPatientView().requests.find(entry => entry.id === request.id).status, "approved");
  assert.deepEqual(store.getRequestHistory(request.id, "patient").map(entry => entry.action), ["submitted", "approved"]);
});

test("doctor consent blocks completion without changing an approved request", () => {
  const store = createDoctorEnabledStore();
  const request = store.submitRequest({ type: "appointment", item: "Sample", detail: "Morning" });
  store.resolveRequest(request.id, "approved");
  store.setConsent({ doctorAccess: false });
  assert.throws(() => store.completeRequest(request.id), /consent/);
  assert.equal(store.getPatientView().requests.find(entry => entry.id === request.id).status, "approved");
  assert.deepEqual(store.getRequestHistory(request.id, "doctor"), []);
  assert.deepEqual(store.getRequestHistory(request.id, "patient").map(entry => entry.action), ["submitted", "approved"]);
});

test("audit summary separates retained outcomes from omitted events", () => {
  const store = createCarePortalStore();
  assert.equal(store.getPatientView().auditSummary.total, 0);
  for (let i = 0; i < 25; i++) store.recordAccessAttempt("doctor");
  const view = store.getPatientView();
  const summary = view.auditSummary;
  assert.equal(summary.total, 25);
  assert.equal(summary.omitted, 5);
  assert.equal(summary.retained.denied, 20);
  assert.equal(summary.retained.doctor, 20);
  assert.equal(summary.retained.allowed, 0);
  summary.retained.denied = 0;
  assert.equal(store.getPatientView().auditSummary.retained.denied, 20);
});

test("retained audit actor counts reconcile with outcome totals", () => {
  const store = createCarePortalStore();
  store.recordAccessAttempt("doctor");
  store.recordAccessAttempt("responder");
  store.triggerSimulatedTriage();
  const summary = store.getPatientView().auditSummary;
  assert.deepEqual(summary.byActor.patient, { allowed: 0, denied: 0 });
  assert.deepEqual(summary.byActor.doctor, { allowed: 0, denied: 1 });
  assert.deepEqual(summary.byActor.responder, { allowed: 0, denied: 1 });
  assert.deepEqual(summary.byActor.system, { allowed: 1, denied: 0 });
  const totals = Object.values(summary.byActor).reduce((sum, actor) => ({
    allowed: sum.allowed + actor.allowed,
    denied: sum.denied + actor.denied,
  }), { allowed: 0, denied: 0 });
  assert.equal(totals.allowed, summary.retained.allowed);
  assert.equal(totals.denied, summary.retained.denied);
  summary.byActor.doctor.denied = 0;
  assert.equal(store.getPatientView().auditSummary.byActor.doctor.denied, 1);
});

test("history summary explicitly reports consent denial", () => {
  const store = createCarePortalStore();
  assert.equal(store.getRequestHistorySummary("req-1", "doctor").accessAllowed, false);
  store.setConsent({ doctorAccess: true });
  assert.equal(store.getRequestHistorySummary("req-1", "doctor").accessAllowed, true);
  store.setConsent({ doctorAccess: false });
  const denied = store.getRequestHistorySummary("req-1", "doctor");
  assert.equal(denied.accessAllowed, false);
  assert.deepEqual(denied.entries, []);
  assert.equal(denied.truncated, false);
  assert.equal(store.getRequestHistorySummary("req-1", "patient").accessAllowed, true);
  store.setConsent({ doctorAccess: true });
  assert.equal(store.getRequestHistorySummary("req-1", "doctor").entries.length, 1);
});

test("timeline summary reports retained actions and isolated latest entry", () => {
  const store = createDoctorEnabledStore();
  const request = store.submitRequest({ type: "appointment", item: "Sample", detail: "Morning" });
  store.updateRequestDetails(request.id, "Afternoon");
  store.updateRequestDetails(request.id, "Evening");
  store.resolveRequest(request.id, "approved");
  const summary = store.getRequestHistorySummary(request.id, "patient");
  assert.deepEqual(summary.actionCounts, { submitted: 1, updated: 2, approved: 1 });
  assert.equal(summary.latestEntry.action, "approved");
  summary.latestEntry.action = "changed";
  summary.actionCounts.updated = 0;
  assert.equal(store.getRequestHistorySummary(request.id, "patient").actionCounts.updated, 2);
  assert.equal(store.getRequestHistorySummary(request.id, "patient").latestEntry.action, "approved");
  store.setConsent({ doctorAccess: false });
  const denied = store.getRequestHistorySummary(request.id, "doctor");
  assert.deepEqual(denied.actionCounts, {});
  assert.equal(denied.latestEntry, null);
});

test("timeline retention counts omitted events without exposing them on denied access", () => {
  const store = createCarePortalStore();
  const request = store.submitRequest({ type: "appointment", item: "Sample", detail: "Initial" });
  for (let i = 0; i < 55; i++) store.updateRequestDetails(request.id, `Update ${i}`);
  const summary = store.getRequestHistorySummary(request.id, "patient");
  assert.equal(summary.entries.length, 50);
  assert.equal(summary.omittedCount, 6);
  assert.equal(summary.truncated, true);
  assert.equal(summary.entries[0].action, "submitted");
  assert.equal(summary.actionCounts.updated, 49);
  assert.equal(summary.latestEntry.action, "updated");
  store.setConsent({ doctorAccess: false });
  const denied = store.getRequestHistorySummary(request.id, "doctor");
  assert.equal(denied.omittedCount, 0);
  assert.equal(denied.truncated, false);
});

test("request filtering rejects unknown keys rather than silently ignoring typos", () => {
  const request = { id: "req-1", item: "Sample", status: "pending", type: "appointment", providerId: null, medicineStatus: null };
  assert.throws(() => filterRequests([request], { statuz: "completed" }), /Unknown request filter/);
  assert.throws(() => filterRequests([request], { workload: "urgent" }), /Invalid workload filter/);
  assert.deepEqual(filterRequests([request], { status: "pending", workload: "open" }), [request]);
});

test("request filtering rejects inherited filter values", () => {
  const request = { id: "req-1", item: "Sample", status: "pending", type: "appointment", providerId: null, medicineStatus: null };
  const filters = Object.create({ status: "completed" });
  assert.throws(() => filterRequests([request], filters), /Invalid request filters/);
});

test("request filtering rejects symbol filter keys", () => {
  const filters = { status: "pending" };
  filters[Symbol("unexpected")] = "ignored";
  assert.throws(() => filterRequests([], filters), /Unknown request filter/);
});

test("provider queues validate filters before applying provider scope", () => {
  const store = createDoctorEnabledStore();
  assert.throws(() => store.getProviderQueue("manual", { statuz: "pending" }), /Unknown request filter/);
  assert.throws(() => store.getProviderQueue("manual", Object.create({ status: "pending" })), /Invalid request filters/);
  assert.throws(() => store.getProviderQueue("manual", { provider: 1 }), /Invalid request provider/);
  assert.throws(() => store.getProviderQueue("manual", { provider: "other" }), /Conflicting provider filter/);
  assert.deepEqual(store.getProviderQueue("manual", { provider: "manual" }), store.getProviderQueue("manual"));
});

test("consent updates reject inherited and symbol fields atomically", () => {
  const store = createCarePortalStore();
  const before = store.getPatientView().consent;
  assert.throws(() => store.setConsent(Object.create({ doctorAccess: false })), /Invalid consent updates/);
  const updates = { doctorAccess: false, [Symbol("extra")]: true };
  assert.throws(() => store.setConsent(updates), /Invalid consent updates/);
  assert.deepEqual(store.getPatientView().consent, before);
  assert.deepEqual(store.setConsent(Object.assign(Object.create(null), { doctorAccess: false })), {
    doctorAccess: false, responderAccess: before.responderAccess
  });
});
