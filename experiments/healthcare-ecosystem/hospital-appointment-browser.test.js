"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname);
const scripts = [
  "provider-directory.js",
  "message-contract.js",
  "notification-plan.js",
  "notification-tracking.js",
  "notification-queue.js",
  "hospital-visit-queue.js",
  "hospital-slot-capacity.js",
  "hospital-appointment-workflow.js"
];

function loadBrowserModules() {
  const context = vm.createContext({});
  context.globalThis = context;
  scripts.forEach(file => {
    const source = fs.readFileSync(path.join(root, file), "utf8");
    vm.runInContext(source, context, { filename: file });
  });
  return context;
}

test("appointment modules expose browser globals in dependency order", () => {
  const context = loadBrowserModules();
  [
    "RakshakProviderDirectory",
    "RakshakMessageContract",
    "RakshakNotificationPlan",
    "RakshakNotificationTracking",
    "RakshakNotificationQueue",
    "RakshakHospitalVisitQueue",
    "RakshakHospitalSlotCapacity",
    "RakshakHospitalAppointmentWorkflow"
  ].forEach(name => assert.ok(context[name], name + " must be available"));

  const workflow = context.RakshakHospitalAppointmentWorkflow;
  const hospitalId = "demo-hospital-1";
  const slot = {
    hospitalId,
    service: "outpatient",
    slot: "demo-slot-2026-12-29T09:00+05:45",
    capacity: 1
  };
  const submitted = workflow.submitAppointmentRequest({
    id: "demo-browser-visit-1",
    hospitalId,
    service: slot.service,
    slot: slot.slot,
    recipientId: "demo-patient-browser-1",
    slotDefinitions: [slot],
    requests: []
  });
  assert.equal(submitted.request.status, "requested");

  const consent = {
    "demo-hospital-coordinator": { in_app: true },
    "demo-patient-browser-1": { in_app: true }
  };
  const alert = workflow.planAppointmentRequestAlert(submitted.request, {
    coordinatorRecipientId: "demo-hospital-coordinator",
    createdAt: "2026-12-28T10:00:00.000Z",
    channels: ["in_app"],
    consentByRecipient: consent
  });
  let queue = workflow.enqueueAppointmentNotifications([], [alert]).records;
  const confirmed = workflow.confirmAppointmentBatch({
    slot,
    requests: submitted.requests,
    selectedIds: [submitted.request.id],
    createdAt: "2026-12-28T10:01:00.000Z",
    channels: ["in_app"],
    consentByRecipient: consent
  });
  queue = workflow.enqueueAppointmentNotifications(queue, confirmed.notifications).records;
  assert.equal(confirmed.requests[0].status, "confirmed");
  assert.equal(queue.length, 2);
  assert.ok(queue.every(item => item.deliveryState === "queued"));

  const completed = workflow.completeAppointmentRequest({
    hospitalId,
    requestId: submitted.request.id,
    requests: confirmed.requests,
    createdAt: "2026-12-28T10:02:00.000Z",
    channels: ["in_app"],
    consentByRecipient: consent
  });
  assert.equal(completed.requests[0].status, "completed");
  assert.equal(completed.notification.message.type, "appointment.completed");
});

test("hospital POV page loads shared service modules before its UI", () => {
  const html = fs.readFileSync(
    path.resolve(root, "../accident-detection/frontend/hospital-pov.html"),
    "utf8"
  );
  const positions = [
    "provider-directory.js",
    "message-contract.js",
    "notification-plan.js",
    "notification-tracking.js",
    "notification-queue.js",
    "hospital-visit-queue.js",
    "hospital-slot-capacity.js",
    "hospital-appointment-workflow.js",
    "./js/hospital-pov.js"
  ].map(script => html.indexOf(script));
  assert.ok(positions.every(position => position >= 0));
  assert.deepEqual(positions, positions.slice().sort((a, b) => a - b));
  assert.match(html, /id="patient-request-form"/);
  assert.match(html, /id="confirm-selected-appointments"/);
});
