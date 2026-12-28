"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createSession, SESSION_KEY } = require("./hospital-appointment-session");

function createMemoryStorage() {
  const entries = new Map();
  return {
    getItem(key) { return entries.has(key) ? entries.get(key) : null; },
    setItem(key, value) { entries.set(key, String(value)); },
    removeItem(key) { entries.delete(key); }
  };
}

test("patient and hospital workspaces read the same tab-scoped appointment queue", () => {
  const storage = createMemoryStorage();
  const patientWorkspace = createSession({ storage, now: () => "2026-12-28T15:00:00.000Z" });
  const submitted = patientWorkspace.submitAppointmentRequest({
    recipientId: "PAT-004", slot: "slot-2026-12-29T10:00+05:45"
  });
  assert.equal(submitted.request.id, "APT-004");
  assert.equal(submitted.request.status, "requested");
  assert.equal(submitted.queued, 1);

  const hospitalWorkspace = createSession({ storage });
  const snapshot = hospitalWorkspace.getSnapshot();
  assert.equal(snapshot.requests.find(item => item.id === "APT-004").recipientId, "PAT-004");
  assert.equal(snapshot.notificationRecords.length, 1);
  assert.equal(snapshot.notificationRecords[0].deliveryState, "queued");
  assert.deepEqual(patientWorkspace.getAppointmentsForPatient("PAT-004").map(item => item.id), ["APT-004"]);

  const confirmed = hospitalWorkspace.confirmAppointments(["APT-004"]);
  assert.equal(confirmed.requests.find(item => item.id === "APT-004").status, "confirmed");
  assert.equal(confirmed.queued, 1);

  const refreshedPatientWorkspace = createSession({ storage });
  assert.equal(refreshedPatientWorkspace.getAppointmentsForPatient("PAT-004")[0].status, "confirmed");
  assert.equal(refreshedPatientWorkspace.getSnapshot().notificationRecords.length, 2);
});

test("patient cancellation updates the shared queue and releases slot capacity", () => {
  const storage = createMemoryStorage();
  const session = createSession({ storage });
  const first = session.submitAppointmentRequest({ recipientId: "PAT-004", slot: "slot-2026-12-29T10:00+05:45" });
  const second = session.submitAppointmentRequest({ recipientId: "PAT-005", slot: "slot-2026-12-29T10:00+05:45" });
  assert.equal(first.request.status, "requested");
  assert.equal(second.request.status, "requested");
  assert.throws(() => session.submitAppointmentRequest({
    recipientId: "PAT-006", slot: "slot-2026-12-29T10:00+05:45"
  }), /No request capacity/);
  assert.throws(() => session.cancelAppointmentByPatient({
    requestId: first.request.id, recipientId: "PAT-005"
  }), /does not own/);

  const cancelled = session.cancelAppointmentByPatient({ requestId: first.request.id, recipientId: "PAT-004" });
  assert.equal(cancelled.request.status, "cancelled");
  const replacement = session.submitAppointmentRequest({
    recipientId: "PAT-006", slot: "slot-2026-12-29T10:00+05:45"
  });
  assert.equal(replacement.request.id, "APT-006");
  assert.equal(session.getCoordinatorSummary().slots[1].requestable, 0);
});

test("coordinator cancellation and completion operate on the shared records", () => {
  const session = createSession({ storage: createMemoryStorage() });
  const submitted = session.submitAppointmentRequest({ recipientId: "PAT-004", slot: "slot-2026-12-29T10:00+05:45" });
  const cancelled = session.cancelAppointmentByCoordinator(submitted.request.id);
  assert.equal(cancelled.request.status, "cancelled");
  const another = session.submitAppointmentRequest({ recipientId: "PAT-005", slot: "slot-2026-12-29T10:00+05:45" });
  session.confirmAppointments([another.request.id]);
  const completed = session.completeAppointment(another.request.id);
  assert.equal(completed.request.status, "completed");
});

test("invalid or stale browser-session data is discarded safely", () => {
  const storage = createMemoryStorage();
  storage.setItem(SESSION_KEY, JSON.stringify({
    version: 1,
    requests: [{ id: "APT-004", isSimulated: false }],
    notificationRecords: [],
    nextVisitNumber: 5
  }));
  const session = createSession({ storage });
  assert.deepEqual(session.getSnapshot().requests.map(item => item.id), ["APT-001", "APT-002", "APT-003"]);
  assert.equal(session.isSharedSessionAvailable(), true);
});

test("session storage failures are reported and the workspace stays in memory", () => {
  const session = createSession({
    storage: {
      getItem() { throw new Error("blocked"); },
      setItem() { throw new Error("blocked"); }
    }
  });
  assert.equal(session.isSharedSessionAvailable(), false);
  const submitted = session.submitAppointmentRequest({
    recipientId: "PAT-004", slot: "slot-2026-12-29T10:00+05:45"
  });
  assert.equal(submitted.request.id, "APT-004");
  assert.equal(session.getAppointmentsForPatient("PAT-004").length, 1);
});

test("appointment actions report when a later session-storage write fails", () => {
  const storage = {
    getItem() { return null; },
    setItem() { throw new Error("quota exceeded"); }
  };
  const session = createSession({ storage });
  assert.equal(session.isSharedSessionAvailable(), true);
  const submitted = session.submitAppointmentRequest({
    recipientId: "PAT-004", slot: "slot-2026-12-29T10:00+05:45"
  });
  assert.equal(submitted.request.id, "APT-004");
  assert.equal(submitted.persisted, false);
  assert.equal(session.isSharedSessionAvailable(), false);
  assert.equal(session.getAppointmentsForPatient("PAT-004").length, 1);
});

test("patient portal and hospital desk load the same shared appointment service", () => {
  const frontend = path.resolve(__dirname, "../accident-detection/frontend");
  const careHtml = fs.readFileSync(path.join(frontend, "care-portal.html"), "utf8");
  const hospitalHtml = fs.readFileSync(path.join(frontend, "hospital-pov.html"), "utf8");
  const careScript = fs.readFileSync(path.join(frontend, "js/care-portal.js"), "utf8");
  const hospitalScript = fs.readFileSync(path.join(frontend, "js/hospital-pov.js"), "utf8");

  for (const html of [careHtml, hospitalHtml]) {
    assert.ok(html.includes("hospital-appointment-session.js"));
    assert.match(html, /Development environment/);
    assert.doesNotMatch(html, /demo|fictional|synthetic|simulated/i);
  }

  assert.ok(careHtml.indexOf("hospital-appointment-session.js") < careHtml.indexOf("./js/care-portal.js"));
  assert.ok(hospitalHtml.indexOf("hospital-appointment-session.js") < hospitalHtml.indexOf("./js/hospital-pov.js"));
  assert.ok(careHtml.includes('id="hospital-appointment-fields"'));
  assert.ok(careHtml.includes('id="patient-appointments-list"'));
  assert.ok(careScript.includes("createSession()"));
  assert.ok(careScript.includes("submitAppointmentRequest"));
  assert.ok(careScript.includes("cancelAppointmentByPatient"));
  assert.ok(hospitalScript.includes("createSession()"));
  assert.ok(hospitalScript.includes("confirmAppointments"));
  assert.ok(hospitalScript.includes("cancelAppointmentByCoordinator"));
});
