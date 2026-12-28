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
  "hospital-appointment-workflow.js",
  "hospital-appointment-session.js"
];


class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName;
    this.className = "";
    this.textContent = "";
    this.value = "";
    this.name = "";
    this.checked = false;
    this.childNodes = [];
    this.listeners = {};
    this.attributes = {};
    this.hidden = false;
    this.type = "";
  }

  append(...nodes) {
    this.childNodes.push(...nodes);
  }

  replaceChildren(...nodes) {
    this.childNodes = [...nodes];
  }

  addEventListener(name, callback) {
    this.listeners[name] = callback;
  }

  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }

  focus() {}
}

function createFakeDocument() {
  const ids = [
    "patient-request-form",
    "patient-reference",
    "appointment-service",
    "appointment-slot",
    "hospital-action-status",
    "appointment-list",
    "slot-table-body",
    "notification-plan-list",
    "hospital-action-list",
    "confirm-selected-appointments",
    "hospital-count-pending",
    "hospital-count-confirmed",
    "hospital-count-completed",
    "hospital-count-cancelled",
    "hospital-count-queued"
  ];
  const elements = new Map(ids.map(id => [id, new FakeElement()]));
  function descendants(node) {
    return node.childNodes.flatMap(child => [child, ...descendants(child)]);
  }
  return {
    elements,
    document: {
      getElementById(id) {
        return elements.get(id) || null;
      },
      createElement(tagName) {
        return new FakeElement(tagName);
      },
      querySelectorAll(selector) {
        if (selector !== 'input[name="selected-appointment"]:checked') return [];
        return [...elements.values()]
          .flatMap(node => [node, ...descendants(node)])
          .filter(node => node.tagName === "input" && node.name === "selected-appointment" && node.checked);
      }
    }
  };
}

function findNodes(root, predicate) {
  return [root, ...root.childNodes.flatMap(child => findNodes(child, predicate))].filter(predicate);
}

function textOf(node) {
  return [node.textContent, ...node.childNodes.map(textOf)].filter(Boolean).join(" ");
}

function loadBrowserModules() {
  const entries = new Map();
  const context = vm.createContext({});
  context.globalThis = context;
  context.sessionStorage = {
    getItem(key) { return entries.has(key) ? entries.get(key) : null; },
    setItem(key, value) { entries.set(key, String(value)); },
    removeItem(key) { entries.delete(key); }
  };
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
    "RakshakHospitalAppointmentWorkflow",
    "RakshakHospitalAppointmentSession"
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
    "hospital-appointment-session.js",
    "./js/hospital-pov.js"
  ].map(script => html.indexOf(script));
  assert.ok(positions.every(position => position >= 0));
  assert.deepEqual(positions, positions.slice().sort((a, b) => a - b));
  assert.match(html, /id="patient-request-form"/);
  assert.match(html, /id="confirm-selected-appointments"/);
});

test("hospital POV page runs request, confirmation and cancellation interactions", () => {
  const context = loadBrowserModules();
  const fake = createFakeDocument();
  context.document = fake.document;
  const uiPath = path.resolve(root, "../accident-detection/frontend/js/hospital-pov.js");
  vm.runInContext(fs.readFileSync(uiPath, "utf8"), context, { filename: "hospital-pov.js" });

  const elements = fake.elements;
  assert.equal(elements.get("hospital-count-pending").textContent, "2");
  assert.equal(elements.get("hospital-count-confirmed").textContent, "1");

  elements.get("patient-reference").value = "PAT-004";
  elements.get("appointment-service").value = "outpatient";
  elements.get("appointment-slot").value = "slot-2026-12-29T10:00+05:45";
  elements.get("patient-request-form").listeners.submit({ preventDefault() {} });
  assert.match(elements.get("hospital-action-status").textContent, /request has been added/);
  assert.equal(elements.get("hospital-count-pending").textContent, "3");
  assert.equal(elements.get("hospital-count-queued").textContent, "1");

  const appointmentList = elements.get("appointment-list");
  const selectedIds = new Set(["APT-001", "APT-004"]);
  findNodes(appointmentList, node => node.tagName === "input" && node.name === "selected-appointment")
    .forEach(node => { node.checked = selectedIds.has(node.value); });
  elements.get("confirm-selected-appointments").listeners.click();
  assert.match(elements.get("hospital-action-status").textContent, /selected appointments have been confirmed/);
  assert.equal(elements.get("hospital-count-confirmed").textContent, "3");
  assert.equal(elements.get("hospital-count-pending").textContent, "1");

  const cancelCard = findNodes(appointmentList, node =>
    node.className === "appointment-card" && textOf(node).includes("APT-001")
  )[0];
  const cancelButton = findNodes(cancelCard, node =>
    node.tagName === "button" && node.textContent === "Cancel appointment"
  )[0];
  cancelButton.listeners.click();
  assert.match(elements.get("hospital-action-status").textContent, /The appointment has been cancelled/);
  assert.equal(elements.get("hospital-count-cancelled").textContent, "1");
  assert.ok(Number(elements.get("hospital-count-queued").textContent) >= 4);
});

test("hospital workspace rejects personal contact details", () => {
  const context = loadBrowserModules();
  const fake = createFakeDocument();
  context.document = fake.document;
  const uiPath = path.resolve(root, "../accident-detection/frontend/js/hospital-pov.js");
  vm.runInContext(fs.readFileSync(uiPath, "utf8"), context, { filename: "hospital-pov.js" });
  fake.elements.get("patient-reference").value = "real-phone-number";
  fake.elements.get("appointment-service").value = "outpatient";
  fake.elements.get("appointment-slot").value = "slot-2026-12-29T10:00+05:45";
  fake.elements.get("patient-request-form").listeners.submit({ preventDefault() {} });
  assert.match(fake.elements.get("hospital-action-status").textContent, /patient reference/);
  assert.equal(fake.elements.get("hospital-count-pending").textContent, "2");
});

test("hospital workspace reports page-only state after a session storage write fails", () => {
  const context = loadBrowserModules();
  context.sessionStorage.setItem = () => { throw new Error("quota exceeded"); };
  const fake = createFakeDocument();
  context.document = fake.document;
  const uiPath = path.resolve(root, "../accident-detection/frontend/js/hospital-pov.js");
  vm.runInContext(fs.readFileSync(uiPath, "utf8"), context, { filename: "hospital-pov.js" });

  fake.elements.get("patient-reference").value = "PAT-004";
  fake.elements.get("appointment-service").value = "outpatient";
  fake.elements.get("appointment-slot").value = "slot-2026-12-29T10:00+05:45";
  fake.elements.get("patient-request-form").listeners.submit({ preventDefault() {} });

  assert.match(fake.elements.get("hospital-action-status").textContent, /only in this page's memory/);
  assert.match(fake.elements.get("hospital-action-status").textContent, /not shared with the patient portal/);
  assert.equal(fake.elements.get("hospital-count-pending").textContent, "3");
});

test("hospital appointment screen uses customer-facing language", () => {
  const html = fs.readFileSync(
    path.resolve(root, "../accident-detection/frontend/hospital-pov.html"),
    "utf8"
  );
  assert.doesNotMatch(html, /demo|fictional|synthetic|simulated/i);
  assert.doesNotMatch(html, /—/);
  assert.match(html, /Development environment/);
  assert.match(html, /do not enter personal or medical information/i);
});
