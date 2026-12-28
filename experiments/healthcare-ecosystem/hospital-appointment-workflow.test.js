"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createVisitRequest, updateVisitRequest } = require("./hospital-visit-queue");
const { getDeliverySummary } = require("./notification-queue");
const {
  submitAppointmentRequest,
  planAppointmentRequestAlert,
  confirmAppointmentBatch,
  completeAppointmentRequest,
  cancelAppointmentRequest,
  cancelAppointmentByPatient,
  enqueueAppointmentNotifications,
  getHospitalCoordinatorSummary
} = require("./hospital-appointment-workflow");

const hospitalId = "demo-hospital-1";
const slot = { hospitalId, service: "outpatient", slot: "demo-2026-01-01T09:00Z", capacity: 2 };
const at = "2026-01-01T09:00:00.000Z";
const consent = {
  "demo-patient-a": { in_app: true, push: true },
  "demo-patient-b": { in_app: true, push: true },
  "demo-patient-c": { in_app: true, push: true },
  "demo-hospital-coordinator": { in_app: true, push: true }
};
const request = (id, recipientId) => createVisitRequest({
  id, hospitalId, service: slot.service, slot: slot.slot, recipientId
});

test("accepts requests only for offered slots with remaining intake capacity", () => {
  const first = submitAppointmentRequest({
    id: "visit-a", hospitalId, service: slot.service, slot: slot.slot,
    recipientId: "demo-patient-a", slotDefinitions: [slot], requests: []
  });
  assert.equal(first.request.status, "requested");
  assert.equal(first.capacity.pending, 1);
  assert.equal(first.capacity.requestable, 1);
  const alert = planAppointmentRequestAlert(first.request, {
    coordinatorRecipientId: "demo-hospital-coordinator",
    createdAt: at,
    channels: ["push"],
    consentByRecipient: consent
  });
  assert.equal(alert.message.type, "appointment.requested");
  assert.equal(alert.plans[0].recipientId, "demo-hospital-coordinator");
  const queuedAlert = enqueueAppointmentNotifications([], [alert]);
  assert.equal(queuedAlert.queued, 1);

  const second = submitAppointmentRequest({
    id: "visit-b", hospitalId, service: slot.service, slot: slot.slot,
    recipientId: "demo-patient-b", slotDefinitions: [slot], requests: first.requests
  });
  assert.equal(second.capacity.requestable, 0);
  assert.throws(() => submitAppointmentRequest({
    id: "visit-c", hospitalId, service: slot.service, slot: slot.slot,
    recipientId: "demo-patient-c", slotDefinitions: [slot], requests: second.requests
  }));
  assert.throws(() => submitAppointmentRequest({
    id: "visit-d", hospitalId, service: slot.service, slot: "unknown-slot",
    recipientId: "demo-patient-c", slotDefinitions: [slot], requests: []
  }));
  assert.throws(() => submitAppointmentRequest({
    id: "visit-d", hospitalId, service: slot.service, slot: slot.slot,
    recipientId: "demo-patient-c", slotDefinitions: [slot, slot], requests: []
  }));
});

test("confirms a batch, plans patient updates and queues them idempotently", () => {
  const requests = [request("visit-a", "demo-patient-a"), request("visit-b", "demo-patient-b"), request("visit-c", "demo-patient-c")];
  const result = confirmAppointmentBatch({
    slot, requests, selectedIds: ["visit-a", "visit-b"],
    createdAt: at, channels: ["in_app", "push"], consentByRecipient: consent
  });

  assert.deepEqual(result.requests.map(item => item.status), ["confirmed", "confirmed", "requested"]);
  assert.equal(requests[0].status, "requested");
  assert.equal(result.notifications.length, 2);
  assert.equal(result.notifications[0].message.type, "appointment.confirmed");
  assert.equal(result.notifications[0].plans.length, 2);
  assert.equal(result.action.type, "appointment.batch_confirmed");
  assert.equal(result.action.actorRole, "coordinator");

  const queued = enqueueAppointmentNotifications([], result.notifications);
  assert.equal(queued.queued, 4);
  assert.equal(queued.duplicates, 0);
  assert.deepEqual(getDeliverySummary(queued.records), {
    queued: 4, sent: 0, delivered: 0, failed: 0, cancelled: 0
  });

  const replay = enqueueAppointmentNotifications(queued.records, result.notifications);
  assert.equal(replay.queued, 0);
  assert.equal(replay.duplicates, 4);
  assert.equal(replay.records.length, 4);
});

test("cancels a pending or confirmed visit and plans a status notification", () => {
  const requests = [updateVisitRequest(request("visit-a", "demo-patient-a"), "confirmed")];
  const result = cancelAppointmentRequest({
    hospitalId, requestId: "visit-a", requests,
    createdAt: at, channels: ["in_app"], consentByRecipient: consent
  });
  assert.equal(result.requests[0].status, "cancelled");
  assert.equal(requests[0].status, "confirmed");
  assert.equal(result.notification.message.type, "appointment.cancelled");
  assert.equal(result.notification.plans[0].recipientId, "demo-patient-a");
  assert.equal(result.notification.plans[0].template, "appointment.cancelled");
  const queued = enqueueAppointmentNotifications([], [result.notification]);
  assert.equal(queued.queued, 1);
  assert.equal(getDeliverySummary(queued.records).queued, 1);
  assert.equal(result.action.type, "appointment.cancelled");
  assert.equal(result.action.actorRole, "coordinator");
  assert.throws(() => cancelAppointmentRequest({
    hospitalId, requestId: "visit-a", requests: result.requests,
    createdAt: at, channels: ["in_app"], consentByRecipient: consent
  }));
});

test("coordinator completes a confirmed visit and queues a patient update", () => {
  const requests = [updateVisitRequest(request("visit-a", "demo-patient-a"), "confirmed")];
  const result = completeAppointmentRequest({
    hospitalId, requestId: "visit-a", requests,
    createdAt: at, channels: ["in_app"], consentByRecipient: consent
  });
  assert.equal(result.requests[0].status, "completed");
  assert.equal(requests[0].status, "confirmed");
  assert.equal(result.notification.message.type, "appointment.completed");
  assert.equal(result.notification.plans[0].recipientId, "demo-patient-a");
  const queued = enqueueAppointmentNotifications([], [result.notification]);
  assert.equal(queued.queued, 1);
  assert.equal(result.action.actorRole, "coordinator");
  assert.throws(() => completeAppointmentRequest({
    hospitalId, requestId: "visit-a", requests: result.requests,
    createdAt: at, channels: ["in_app"], consentByRecipient: consent
  }));
});

test("patient cancellation releases capacity and alerts the hospital coordinator", () => {
  const requests = [updateVisitRequest(request("visit-a", "demo-patient-a"), "confirmed")];
  const args = {
    hospitalId,
    requestId: "visit-a",
    patientRecipientId: "demo-patient-a",
    coordinatorRecipientId: "demo-hospital-coordinator",
    requests,
    createdAt: at,
    channels: ["push"],
    consentByRecipient: consent
  };
  assert.throws(() => cancelAppointmentByPatient({
    ...args, patientRecipientId: "demo-patient-b"
  }));
  const result = cancelAppointmentByPatient(args);
  assert.equal(result.requests[0].status, "cancelled");
  assert.equal(requests[0].status, "confirmed");
  assert.equal(result.notification.message.type, "appointment.cancelled_by_patient");
  assert.equal(result.notification.plans[0].recipientId, "demo-hospital-coordinator");
  assert.equal(result.action.actorRole, "patient");
  const queued = enqueueAppointmentNotifications([], [result.notification]);
  assert.equal(queued.queued, 1);
  const capacity = getHospitalCoordinatorSummary(hospitalId, result.requests, [slot]).slots[0];
  assert.equal(capacity.available, 2);
  assert.equal(capacity.requestable, 2);
});

test("coordinator summary shows status counts, service load and slot capacity", () => {
  const requests = [
    updateVisitRequest(request("visit-a", "demo-patient-a"), "confirmed"),
    request("visit-b", "demo-patient-b"),
    updateVisitRequest(request("visit-c", "demo-patient-c"), "cancelled")
  ];
  const summary = getHospitalCoordinatorSummary(hospitalId, requests, [slot]);
  assert.equal(summary.total, 3);
  assert.deepEqual(summary.counts, { requested: 1, confirmed: 1, completed: 0, cancelled: 1 });
  assert.deepEqual(summary.byService, { outpatient: 3 });
  assert.deepEqual(summary.pendingRequests.map(item => item.id), ["visit-b"]);
  assert.equal(summary.slots[0].available, 1);
  assert.equal(summary.isSimulated, true);
});

test("rejects confirmation when capacity or recipient consent is insufficient", () => {
  const requests = [request("visit-a", "demo-patient-a"), request("visit-b", "demo-patient-b"), request("visit-c", "demo-patient-c")];
  assert.throws(() => confirmAppointmentBatch({
    slot, requests, selectedIds: ["visit-a", "visit-b", "visit-c"],
    createdAt: at, channels: ["in_app"], consentByRecipient: consent
  }));
  assert.throws(() => confirmAppointmentBatch({
    slot, requests, selectedIds: ["visit-a"],
    createdAt: at, channels: ["push"], consentByRecipient: { "demo-patient-a": { push: false } }
  }));
  const inheritedConsent = Object.create({ push: true });
  assert.throws(() => confirmAppointmentBatch({
    slot, requests, selectedIds: ["visit-a"],
    createdAt: at, channels: ["push"], consentByRecipient: { "demo-patient-a": inheritedConsent }
  }));
  assert.deepEqual(requests.map(item => item.status), ["requested", "requested", "requested"]);
});

test("rejects missing synthetic recipient and invalid coordinator slot definitions", () => {
  const missingRecipient = createVisitRequest({
    id: "visit-no-recipient", hospitalId, service: slot.service, slot: slot.slot
  });
  assert.throws(() => confirmAppointmentBatch({
    slot, requests: [missingRecipient], selectedIds: ["visit-no-recipient"],
    createdAt: at, channels: ["in_app"], consentByRecipient: {}
  }));
  assert.throws(() => getHospitalCoordinatorSummary(hospitalId, [], [slot, slot]));
  assert.throws(() => getHospitalCoordinatorSummary(hospitalId, [], [{ ...slot, hospitalId: "other" }]));
});
