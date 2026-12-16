"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { createCarePortalStore } = require("./care-portal-store");

test("patient request appears in doctor queue and updates patient status when resolved", () => {
  const store = createCarePortalStore(() => "2026-12-16T10:00:00.000Z");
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

  const doctorView = store.getDoctorView();
  assert.equal(doctorView.accessAllowed, false);
  assert.equal(doctorView.patientSummary, null);

  const patientView = store.getPatientView();
  assert.equal(patientView.auditLog[0].actor, "doctor");
  assert.equal(patientView.auditLog[0].outcome, "DENIED");
});

test("responder view is masked by default and exposes only bloodGroup and criticalAllergies when enabled", () => {
  const store = createCarePortalStore(() => "2026-12-16T10:00:00.000Z");

  const deniedView = store.getResponderView();
  assert.equal(deniedView.accessAllowed, false);
  assert.equal(deniedView.emergencyCard, null);

  store.setConsent({ responderAccess: true });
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

test("rejects invalid request types and unknown request IDs", () => {
  const store = createCarePortalStore();
  assert.throws(
    () => store.submitRequest({ type: "emergency", item: "x", detail: "y" }),
    /refill or appointment/,
  );
  assert.throws(
    () => store.resolveRequest("req-999", "approved"),
    /Unknown request/,
  );
});