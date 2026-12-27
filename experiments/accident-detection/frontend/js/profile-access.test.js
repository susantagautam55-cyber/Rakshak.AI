"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {
  SAMPLE_RECORD,
  createAuditEntry,
  getAuthorizedProfileView,
} = require("./profile-access");

test("patient role sees full fictional record", () => {
  const view = getAuthorizedProfileView("patient", false);
  assert.equal(view.allowed, true);
  assert.equal(view.fields.emergencyContact, SAMPLE_RECORD.emergencyContact);
  assert.equal(view.fields.visitNotes, SAMPLE_RECORD.visitNotes);
});

test("clinician access requires explicit consent and masks the emergency contact", () => {
  const denied = getAuthorizedProfileView("clinician", false);
  assert.equal(denied.allowed, false);
  assert.equal(denied.fields, null);

  const view = getAuthorizedProfileView("clinician", false, SAMPLE_RECORD, true);
  assert.equal(view.allowed, true);
  assert.deepEqual(view.fields.criticalAllergies, SAMPLE_RECORD.criticalAllergies);
  assert.equal(Object.hasOwn(view.fields, "emergencyContact"), false);
});

test("responder role is blocked when emergency consent is off", () => {
  const view = getAuthorizedProfileView("responder", false);
  assert.equal(view.allowed, false);
  assert.equal(view.fields, null);
});

test("responder role sees only blood group and critical allergies when consent is on", () => {
  const view = getAuthorizedProfileView("responder", true);
  assert.equal(view.allowed, true);
  assert.deepEqual(Object.keys(view.fields).sort(), ["bloodGroup", "criticalAllergies"]);
});

test("rejects non-simulated records and unknown roles", () => {
  assert.throws(() => getAuthorizedProfileView("admin", true), /Unsupported role/);
  assert.throws(
    () => getAuthorizedProfileView("patient", true, { is_simulated: false }),
    /fictional simulated sample records/,
  );
});

test("createAuditEntry records ALLOWED or DENIED outcomes", () => {
  const denied = createAuditEntry("responder", "VIEW_TRIAGE", false, "2026-12-15T00:00:00.000Z");
  assert.equal(denied.outcome, "DENIED");
  assert.equal(denied.role, "responder");
});