"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const sessionApi = require("./blood-coordination-session");
const bloodApi = require("./blood-request-preview");
const staffApi = require("./staff-roster");
const planner = require("./notification-plan");
const queue = require("./notification-queue");

function createStorage() {
  const values = new Map();
  return {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key)
  };
}

function submit(storage, overrides = {}) {
  return sessionApi.submitPatientRequest({
    storage,
    bloodApi,
    staffApi,
    planner,
    queue,
    now: "2026-12-28T20:30:00+05:45",
    location: "Kushma District Hospital",
    slipAvailable: true,
    sampleOnly: true,
    ...overrides
  });
}

test("patient intake creates a request and one queued in-app notice in the shared session", () => {
  const storage = createStorage();
  const result = submit(storage);
  const loaded = sessionApi.readSession(storage, bloodApi);

  assert.equal(result.request.id, "BLD-0001");
  assert.equal(result.request.intake.source, "patient_portal");
  assert.equal(result.request.intake.location, "Kushma District Hospital");
  assert.equal(result.request.intake.slipStatus, "available_for_in_person_review");
  assert.equal(result.request.status, "submitted");
  assert.equal(result.request.coordinatorId, sessionApi.STAFF_IDS.primary);
  assert.equal(result.request.backupId, sessionApi.STAFF_IDS.backup);
  assert.equal(loaded.valid, true);
  assert.equal(loaded.session.selectedId, result.request.id);
  assert.equal(loaded.session.requests.length, 1);
  assert.equal(loaded.session.notifications.length, 1);
  assert.equal(loaded.session.notifications[0].deliveryState, "queued");
  assert.equal(loaded.session.notifications[0].plan.channel, "in_app");
});

test("new requests keep the sequence and existing coordinator records", () => {
  const storage = createStorage();
  submit(storage);
  const second = submit(storage, { now: "2026-12-28T20:31:00+05:45" });
  const loaded = sessionApi.readSession(storage, bloodApi);

  assert.equal(second.request.id, "BLD-0002");
  assert.deepEqual(loaded.session.requests.map(item => item.id), ["BLD-0001", "BLD-0002"]);
  assert.equal(loaded.session.notifications.length, 2);
  assert.equal(loaded.session.selectedId, "BLD-0002");
});

test("patient intake uses the shared preview clock when the page clock is earlier", () => {
  const storage = createStorage();
  const session = sessionApi.createEmptySession("2026-12-28T20:30:00+05:45");
  session.clock = Date.parse("2026-12-28T20:36:00+05:45");
  sessionApi.writeSession(storage, session);

  const result = submit(storage, { now: "2026-12-28T20:30:00+05:45" });
  assert.equal(result.request.createdAt, "2026-12-28T14:51:00.000Z");
  assert.equal(result.request.intake.submittedAt, result.request.createdAt);
  assert.equal(result.session.clock, Date.parse(result.request.createdAt));
});

test("intake refuses a request without an available slip or sample-only confirmation", () => {
  const storage = createStorage();
  assert.throws(() => submit(storage, { slipAvailable: false }), /request slip/);
  assert.throws(() => submit(storage, { sampleOnly: false }), /Only sample information/);
  assert.throws(() => submit(storage, { location: "Unlisted facility" }), /listed sample location/);
  assert.equal(sessionApi.readSession(storage, bloodApi).session, null);
});

test("intake refuses requests when two coordinators are not marked on duty", () => {
  const storage = createStorage();
  const state = sessionApi.createEmptySession("2026-12-28T20:30:00+05:45");
  state.primaryDuty = false;
  assert.equal(sessionApi.writeSession(storage, state), true);
  assert.throws(() => submit(storage), /Two on-duty coordinators required/);
  assert.equal(sessionApi.readSession(storage, bloodApi).session.requests.length, 0);
});

test("intake does not claim success when tab storage is unavailable or invalid", () => {
  const unavailable = { getItem() { throw new Error("blocked"); } };
  assert.throws(() => submit(unavailable), /cannot retain the request/);
  assert.throws(() => submit(null), /cannot retain the request/);

  const invalid = createStorage();
  invalid.setItem(sessionApi.SESSION_KEY, "{invalid");
  assert.throws(() => submit(invalid), /saved blood workspace cannot be read/);
});

test("patient can withdraw an unacknowledged request and cancel its queued notice", () => {
  const storage = createStorage();
  const created = submit(storage);
  const result = sessionApi.cancelPatientRequest({
    storage,
    bloodApi,
    queue,
    requestId: created.request.id,
    now: "2026-12-28T20:32:00+05:45"
  });
  const loaded = sessionApi.readSession(storage, bloodApi);

  assert.equal(result.request.status, "cancelled");
  assert.equal(result.request.cancelledAt, "2026-12-28T14:47:00.000Z");
  assert.match(result.request.history.at(-1), /withdrew the request/);
  assert.equal(loaded.session.requests[0].status, "cancelled");
  assert.equal(loaded.session.notifications[0].deliveryState, "cancelled");
});

test("patient cancellation reports unavailable browser storage", () => {
  assert.throws(() => sessionApi.cancelPatientRequest({
    storage: null,
    bloodApi,
    queue,
    requestId: "BLD-0001",
    now: "2026-12-28T20:32:00+05:45"
  }), /cannot access the saved request/);
});

test("patient withdrawal cancels both primary and backup plans and preserves preview time", () => {
  const storage = createStorage();
  const created = submit(storage);
  const saved = sessionApi.readSession(storage, bloodApi).session;
  const backupRequest = bloodApi.escalateBloodRequest(
    created.request,
    "2026-12-28T20:34:00+05:45"
  );
  const backupPlan = planner.planNotification(backupRequest.backupMessage, "in_app", { in_app: true });
  saved.requests = bloodApi.upsertBloodRequest(saved.requests, backupRequest);
  saved.notifications = queue.queueNotification(saved.notifications, backupPlan).records;
  saved.clock = Date.parse("2026-12-28T20:40:00+05:45");
  sessionApi.writeSession(storage, saved);

  const result = sessionApi.cancelPatientRequest({
    storage,
    bloodApi,
    queue,
    requestId: created.request.id,
    now: "2026-12-28T20:35:00+05:45"
  });

  assert.deepEqual(result.session.notifications.map(item => item.deliveryState), ["cancelled", "cancelled"]);
  assert.equal(result.request.cancelledAt, "2026-12-28T14:55:00.000Z");
  assert.equal(result.session.clock, Date.parse(result.request.cancelledAt));
});

test("patient cannot cancel a request after coordinator acknowledgment", () => {
  const storage = createStorage();
  const created = submit(storage);
  const loaded = sessionApi.readSession(storage, bloodApi);
  const roster = staffApi.createStaffRoster("blood-services", [
    { id: sessionApi.STAFF_IDS.primary, role: "coordinator", availability: "on_duty" },
    { id: sessionApi.STAFF_IDS.backup, role: "coordinator", availability: "on_duty" }
  ]);
  let request = bloodApi.recordBloodDelivery(created.request, sessionApi.STAFF_IDS.primary, "sent");
  request = bloodApi.recordBloodDelivery(request, sessionApi.STAFF_IDS.primary, "delivered");
  request = bloodApi.acknowledgeBloodRequest(request, sessionApi.STAFF_IDS.primary, staffApi.listDutyCoordinators(roster));
  loaded.session.requests = bloodApi.upsertBloodRequest(loaded.session.requests, request);
  assert.equal(sessionApi.writeSession(storage, loaded.session), true);

  assert.throws(() => sessionApi.cancelPatientRequest({
    storage,
    bloodApi,
    queue,
    requestId: request.id,
    now: "2026-12-28T20:32:00+05:45"
  }), /alert has been sent or a coordinator has acknowledged/);
  assert.equal(sessionApi.readSession(storage, bloodApi).session.requests[0].status, "acknowledged");
});

test("patient cannot withdraw after an alert is sent even before acknowledgment", () => {
  const storage = createStorage();
  const created = submit(storage);
  const saved = sessionApi.readSession(storage, bloodApi).session;
  const sent = bloodApi.recordBloodDelivery(created.request, sessionApi.STAFF_IDS.primary, "sent");
  saved.requests = bloodApi.upsertBloodRequest(saved.requests, sent);
  sessionApi.writeSession(storage, saved);

  assert.throws(() => sessionApi.cancelPatientRequest({
    storage,
    bloodApi,
    queue,
    requestId: sent.id,
    now: "2026-12-28T20:32:00+05:45"
  }), /alert has been sent or a coordinator has acknowledged/);
  assert.equal(sessionApi.readSession(storage, bloodApi).session.requests[0].status, "submitted");
});

test("patient cannot cancel another intake type or an unknown request", () => {
  const storage = createStorage();
  submit(storage);
  assert.throws(() => sessionApi.cancelPatientRequest({
    storage, bloodApi, queue, requestId: "BLD-9999", now: "2026-12-28T20:32:00+05:45"
  }), /not found/);
  assert.throws(() => sessionApi.cancelPatientRequest({
    storage, bloodApi, queue, requestId: "BLD-0001", now: "not-a-time"
  }), /Valid cancellation time required/);
});

test("session validation rejects malformed request records", () => {
  const malformed = sessionApi.createEmptySession("2026-12-28T20:30:00+05:45");
  malformed.requests.push({ id: "BLD-0001", isSimulated: false, status: "submitted" });
  assert.equal(sessionApi.validSession(malformed, bloodApi), false);
});
