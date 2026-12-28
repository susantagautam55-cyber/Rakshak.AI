"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname);
const scripts = [
  ["message-contract.js", path.join(root, "message-contract.js")],
  ["blood-request-preview.js", path.join(root, "blood-request-preview.js")],
  ["notification-plan.js", path.join(root, "notification-plan.js")],
  ["notification-tracking.js", path.join(root, "notification-tracking.js")],
  ["notification-queue.js", path.join(root, "notification-queue.js")],
  ["staff-roster.js", path.join(root, "staff-roster.js")],
  ["blood-coordination-session.js", path.join(root, "blood-coordination-session.js")]
];

class FakeElement {
  constructor(tagName = "div") {
    this.tagName = tagName;
    this.textContent = "";
    this.value = "";
    this.checked = false;
    this.disabled = false;
    this.hidden = false;
    this.childNodes = [];
    this.listeners = {};
  }

  addEventListener(name, callback) {
    this.listeners[name] = callback;
  }

  appendChild(node) {
    this.childNodes.push(node);
    return node;
  }

  replaceChildren(...nodes) {
    this.childNodes = [...nodes];
  }

  setAttribute(name, value) {
    this[name] = value;
  }

  reset() {
    this.value = "";
    this.checked = false;
  }
}

function loadPatientIntake(storage, confirmResult = true) {
  const loaded = loadBloodPreview(storage);
  const ids = [
    "blood-request-intake-form",
    "blood-request-intake-status",
    "blood-request-intake-list",
    "blood-request-intake-summary",
    "blood-request-refresh",
    "blood-request-location",
    "blood-request-slip",
    "blood-request-sample-only"
  ];
  const elements = new Map(ids.map(id => [id, new FakeElement()]));
  elements.get("blood-request-location").value = "Kushma District Hospital";
  elements.get("blood-request-slip").checked = true;
  elements.get("blood-request-sample-only").checked = true;
  loaded.context.confirm = () => confirmResult;
  loaded.context.document = {
    getElementById(id) {
      return elements.get(id) || null;
    },
    createElement(tagName) {
      return new FakeElement(tagName);
    }
  };
  const uiPath = path.resolve(root, "../accident-detection/frontend/js/blood-request-intake.js");
  vm.runInContext(fs.readFileSync(uiPath, "utf8"), loaded.context, { filename: "blood-request-intake.js" });
  return { context: loaded.context, elements };
}

function loadBloodPreview(storage) {
  const context = vm.createContext({ sessionStorage: storage });
  context.globalThis = context;
  scripts.forEach(([name, file]) => {
    vm.runInContext(fs.readFileSync(file, "utf8"), context, { filename: name });
  });
  const uiPath = path.resolve(root, "../accident-detection/frontend/js/blood-coordination.js");
  const uiSource = fs.readFileSync(uiPath, "utf8");
  const ids = [...uiSource.matchAll(/element\("([^"]+)"\)/g)].map(match => match[1]);
  const elements = new Map([...new Set(ids)].map(id => [id, new FakeElement()]));
  const document = {
    getElementById(id) {
      return elements.get(id) || null;
    },
    createElement(tagName) {
      return new FakeElement(tagName);
    }
  };
  context.document = document;
  elements.get("role").value = "patient";
  elements.get("queueFilter").value = "all";
  elements.get("primaryDuty").checked = true;
  elements.get("backupDuty").checked = true;
  vm.runInContext(uiSource, context, { filename: "blood-coordination.js" });
  return { context, elements };
}

test("blood coordination scripts expose isolated browser globals", () => {
  const context = vm.createContext({});
  context.globalThis = context;
  scripts.forEach(([name, file]) => {
    vm.runInContext(fs.readFileSync(file, "utf8"), context, { filename: name });
  });
  assert.ok(context.RakshakMessageContract);
  assert.ok(context.RakshakBloodPreview);
  assert.ok(context.RakshakNotificationPlan);
  assert.ok(context.RakshakNotificationTracking);
  assert.ok(context.RakshakNotificationQueue);
  assert.ok(context.RakshakStaffRoster);
});

test("patient portal displays request progress and can cancel before acknowledgment", () => {
  const values = new Map();
  const storage = {
    getItem: key => values.get(key) || null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key)
  };
  const session = require("./blood-coordination-session");
  session.submitPatientRequest({
    storage,
    bloodApi: require("./blood-request-preview"),
    staffApi: require("./staff-roster"),
    planner: require("./notification-plan"),
    queue: require("./notification-queue"),
    now: "2026-12-28T20:30:00+05:45",
    location: "Kushma District Hospital",
    slipAvailable: true,
    sampleOnly: true
  });
  const { elements } = loadPatientIntake(storage);
  const rows = elements.get("blood-request-intake-list").childNodes;
  assert.equal(rows.length, 1);
  assert.match(rows[0].childNodes[0].textContent, /Awaiting coordinator response/);
  assert.match(rows[0].childNodes[3].textContent, /Waiting for a coordinator/);
  const cancel = rows[0].childNodes.find(node => node.textContent === "Cancel request");
  assert.ok(cancel);
  cancel.listeners.click();
  const saved = session.readSession(storage, require("./blood-request-preview"));
  assert.equal(saved.session.requests[0].status, "cancelled");
  assert.equal(saved.session.notifications[0].deliveryState, "cancelled");
  assert.match(elements.get("blood-request-intake-status").textContent, /was cancelled/);
});

test("patient portal asks before cancelling a request", () => {
  const values = new Map();
  const storage = {
    getItem: key => values.get(key) || null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key)
  };
  const session = require("./blood-coordination-session");
  session.submitPatientRequest({
    storage,
    bloodApi: require("./blood-request-preview"),
    staffApi: require("./staff-roster"),
    planner: require("./notification-plan"),
    queue: require("./notification-queue"),
    now: "2026-12-28T20:30:00+05:45",
    location: "Kushma District Hospital",
    slipAvailable: true,
    sampleOnly: true
  });
  const { elements } = loadPatientIntake(storage, false);
  const cancel = elements.get("blood-request-intake-list").childNodes[0].childNodes
    .find(node => node.textContent === "Cancel request");
  assert.ok(cancel);
  cancel.listeners.click();
  assert.equal(session.readSession(storage, require("./blood-request-preview")).session.requests[0].status, "submitted");
  assert.equal(elements.get("blood-request-intake-status").textContent, "");
});

test("patient portal hides withdrawal after coordinator acknowledgment and explains next step", () => {
  const values = new Map();
  const storage = {
    getItem: key => values.get(key) || null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key)
  };
  const session = require("./blood-coordination-session");
  const blood = require("./blood-request-preview");
  const staff = require("./staff-roster");
  const created = session.submitPatientRequest({
    storage,
    bloodApi: blood,
    staffApi: staff,
    planner: require("./notification-plan"),
    queue: require("./notification-queue"),
    now: "2026-12-28T20:30:00+05:45",
    location: "Kushma District Hospital",
    slipAvailable: true,
    sampleOnly: true
  });
  const { elements } = loadPatientIntake(storage);
  const initialRow = elements.get("blood-request-intake-list").childNodes[0];
  assert.match(initialRow.childNodes[0].textContent, /Awaiting coordinator response/);

  const roster = staff.createStaffRoster("blood-services", [
    { id: session.STAFF_IDS.primary, role: "coordinator", availability: "on_duty" },
    { id: session.STAFF_IDS.backup, role: "coordinator", availability: "on_duty" }
  ]);
  let request = blood.recordBloodDelivery(created.request, session.STAFF_IDS.primary, "sent");
  request = blood.recordBloodDelivery(request, session.STAFF_IDS.primary, "delivered");
  request = blood.acknowledgeBloodRequest(request, session.STAFF_IDS.primary, staff.listDutyCoordinators(roster));
  const stored = session.readSession(storage, blood).session;
  stored.requests = blood.upsertBloodRequest(stored.requests, request);
  session.writeSession(storage, stored);

  elements.get("blood-request-refresh").listeners.click();
  const row = elements.get("blood-request-intake-list").childNodes[0];
  assert.match(row.childNodes[0].textContent, /Coordinator acknowledged/);
  assert.match(row.childNodes[3].textContent, /does not confirm blood availability/);
  assert.match(row.childNodes[5].textContent, /contact the organisation directly/);
  assert.equal(row.childNodes.some(node => node.textContent === "Cancel request"), false);
});

test("patient portal removes withdrawal after an alert is sent", () => {
  const values = new Map();
  const storage = {
    getItem: key => values.get(key) || null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key)
  };
  const session = require("./blood-coordination-session");
  const blood = require("./blood-request-preview");
  const created = session.submitPatientRequest({
    storage,
    bloodApi: blood,
    staffApi: require("./staff-roster"),
    planner: require("./notification-plan"),
    queue: require("./notification-queue"),
    now: "2026-12-28T20:30:00+05:45",
    location: "Kushma District Hospital",
    slipAvailable: true,
    sampleOnly: true
  });
  const saved = session.readSession(storage, blood).session;
  const sent = blood.recordBloodDelivery(created.request, session.STAFF_IDS.primary, "sent");
  saved.requests = blood.upsertBloodRequest(saved.requests, sent);
  session.writeSession(storage, saved);

  const { elements } = loadPatientIntake(storage);
  const row = elements.get("blood-request-intake-list").childNodes[0];
  assert.equal(row.childNodes.some(node => node.textContent === "Cancel request"), false);
  assert.match(row.childNodes[3].textContent, /alert has been sent/);
  assert.match(row.childNodes[5].textContent, /contact the organisation directly/);
});

test("patient portal intake appears in the coordinator queue and receives status updates", () => {
  const values = new Map();
  const storage = {
    getItem: key => values.get(key) || null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key)
  };
  const result = require("./blood-coordination-session").submitPatientRequest({
    storage,
    bloodApi: require("./blood-request-preview"),
    staffApi: require("./staff-roster"),
    planner: require("./notification-plan"),
    queue: require("./notification-queue"),
    now: "2026-12-28T20:30:00+05:45",
    location: "Kushma District Hospital",
    slipAvailable: true,
    sampleOnly: true
  });
  const { elements } = loadBloodPreview(storage);

  assert.equal(result.request.id, "BLD-0001");
  assert.equal(elements.get("requestPicker").value, "BLD-0001");
  assert.match(elements.get("overview").textContent, /Request status: submitted/);
  assert.match(elements.get("overview").textContent, /Requested location: Kushma District Hospital/);
  assert.match(elements.get("overview").textContent, /has not been verified/);
  assert.match(elements.get("queueStatus").textContent, /1 queued/);

  elements.get("role").value = "primary";
  elements.get("role").listeners.change();
  elements.get("deliver").listeners.click();
  elements.get("ack").listeners.click();

  const saved = require("./blood-coordination-session").readSession(
    storage,
    require("./blood-request-preview")
  );
  assert.equal(saved.session.requests[0].status, "acknowledged");
  assert.equal(saved.session.requests[0].ownerId, "STAFF-PRIMARY");
  assert.equal(saved.session.requests[0].intake.location, "Kushma District Hospital");
});

test("care portal presents the patient intake form and loads its dependencies first", () => {
  const frontend = path.resolve(root, "../accident-detection/frontend");
  const html = fs.readFileSync(path.join(frontend, "care-portal.html"), "utf8");
  for (const required of [
    "blood-request-intake-form",
    "blood-request-location",
    "blood-request-slip",
    "blood-request-sample-only",
    "blood-request-refresh",
    "blood-request-intake-list"
  ]) assert.match(html, new RegExp(required));
  const expected = [
    "message-contract.js",
    "notification-plan.js",
    "notification-queue.js",
    "blood-request-preview.js",
    "staff-roster.js",
    "blood-coordination-session.js",
    "./js/care-portal.js",
    "./js/blood-request-intake.js"
  ];
  const positions = expected.map(script => html.indexOf(script));
  assert.ok(positions.every(position => position >= 0));
  assert.deepEqual(positions, positions.slice().sort((a, b) => a - b));
});

test("blood request can be delivered, acknowledged, prepared and closed", () => {
  const { elements } = loadBloodPreview();
  assert.match(elements.get("rosterStatus").textContent, /Two coordinators are available/);

  elements.get("submit").listeners.click();
  assert.equal(elements.get("patientStatus").textContent, "submitted");
  assert.match(elements.get("queueStatus").textContent, /([12]) queued/);

  elements.get("role").value = "primary";
  elements.get("role").listeners.change();
  assert.match(elements.get("staffStatus").textContent, /Alert status: queued/);
  elements.get("deliver").listeners.click();
  assert.match(elements.get("staffStatus").textContent, /Alert status: delivered/);
  assert.equal(elements.get("ack").disabled, false);

  elements.get("ack").listeners.click();
  assert.match(elements.get("overview").textContent, /acknowledged/);
  elements.get("ready").listeners.click();
  assert.match(elements.get("overview").textContent, /arrangements_ready/);
  elements.get("close").listeners.click();
  assert.match(elements.get("overview").textContent, /closed/);
});

test("unacknowledged requests can alert the backup after the simulated threshold", () => {
  const { elements } = loadBloodPreview();
  elements.get("submit").listeners.click();
  elements.get("advance").listeners.click();
  assert.equal(elements.get("escalate").disabled, false);
  elements.get("escalate").listeners.click();
  assert.match(elements.get("messageStatus").textContent, /Backup alert status: queued/);
  assert.match(elements.get("queueStatus").textContent, /([12]) queued/);

  elements.get("role").value = "backup";
  elements.get("role").listeners.change();
  elements.get("deliver").listeners.click();
  assert.match(elements.get("staffStatus").textContent, /Alert status: delivered/);
  elements.get("ack").listeners.click();
  assert.match(elements.get("overview").textContent, /acknowledged/);
  assert.match(elements.get("overview").textContent, /Responsible coordinator: Backup coordinator/);
});

test("manual fallback remains separate from acknowledgment", () => {
  const { elements } = loadBloodPreview();
  elements.get("submit").listeners.click();
  elements.get("fallback").listeners.click();
  assert.match(elements.get("messageStatus").textContent, /Primary alert status: queued/);
  assert.equal(elements.get("contacted").disabled, false);
  elements.get("contacted").listeners.click();
  assert.match(elements.get("attentionStatus").textContent, /contacted/);
  assert.match(elements.get("overview").textContent, /submitted/);
});

test("blood coordination page loads shared modules before its page script", () => {
  const htmlPath = path.resolve(root, "../accident-detection/frontend/blood-coordination.html");
  const html = fs.readFileSync(htmlPath, "utf8");
  const expected = [
    "message-contract.js",
    "blood-request-preview.js",
    "notification-plan.js",
    "notification-tracking.js",
    "notification-queue.js",
    "staff-roster.js",
    "blood-coordination-session.js",
    "./js/blood-coordination.js"
  ];
  const positions = expected.map(script => html.indexOf(script));
  assert.ok(positions.every(position => position >= 0));
  assert.deepEqual(positions, positions.slice().sort((a, b) => a - b));

  const overview = fs.readFileSync(
    path.resolve(root, "../accident-detection/frontend/blood-pov.html"),
    "utf8"
  );
  assert.match(overview, /blood-coordination\.html/);
  assert.match(overview, /does not receive medical documents/);
});

test("insufficient duty coverage disables new requests", () => {
  const { elements } = loadBloodPreview();
  elements.get("primaryDuty").checked = false;
  elements.get("primaryDuty").listeners.change();
  assert.match(elements.get("rosterStatus").textContent, /Two coordinators are not available/);
  assert.equal(elements.get("submit").disabled, true);
});

test("overdue backup response is flagged for manual review", () => {
  const { elements } = loadBloodPreview();
  elements.get("submit").listeners.click();
  elements.get("advance").listeners.click();
  elements.get("escalate").listeners.click();
  elements.get("advance").listeners.click();
  assert.equal(elements.get("unattended").disabled, false);
  elements.get("unattended").listeners.click();
  assert.match(elements.get("attentionStatus").textContent, /Manual review required/);
});

test("blood services screens use customer-facing language", () => {
  const frontend = path.resolve(root, "../accident-detection/frontend");
  for (const file of ["blood-pov.html", "blood-coordination.html"]) {
    const html = fs.readFileSync(path.join(frontend, file), "utf8");
    assert.doesNotMatch(html, /demo|fictional|synthetic|simulated/i);
    assert.doesNotMatch(html, /—/);
    assert.match(html, /Development environment/);
  }
});

test("blood requests and coordinator updates survive a tab reload", () => {
  const values = new Map();
  const storage = {
    getItem: key => values.get(key) || null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key)
  };
  const first = loadBloodPreview(storage).elements;
  first.get("submit").listeners.click();
  first.get("role").value = "primary";
  first.get("role").listeners.change();
  first.get("deliver").listeners.click();
  first.get("ack").listeners.click();
  const second = loadBloodPreview(storage).elements;
  assert.match(second.get("overview").textContent, /acknowledged/);
  assert.match(second.get("overview").textContent, /Primary coordinator/);
  second.get("submit").listeners.click();
  assert.equal(second.get("requestPicker").value, "BLD-0002");
  second.get("reset").listeners.click();
  const third = loadBloodPreview(storage).elements;
  assert.match(third.get("workload").textContent, /Total requests: 0/);
});
