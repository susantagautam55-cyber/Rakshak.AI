"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const contract = require("../safety-contract.json");
const { findForbiddenMatches } = require("../check-safety-contract");

test("safety scanner rejects messaging providers and dispatch actions", () => {
  assert.ok(findForbiddenMatches("require('twilio')", contract.forbiddenPatterns).length > 0);
  assert.ok(findForbiddenMatches('{"dependencies":{"whatsapp":"1.0.0"}}', contract.forbiddenPatterns).length > 0);
  assert.ok(findForbiddenMatches("client.messages.create(payload)", contract.forbiddenPatterns).length > 0);
  assert.ok(findForbiddenMatches("sendEmergencySMS()", contract.forbiddenPatterns).length > 0);
});

test("safety scanner rejects emergency-service URLs but allows the local analysis endpoint", () => {
  assert.ok(findForbiddenMatches(
    "fetch('https://api.example/emergency-dispatch')",
    contract.forbiddenPatterns,
  ).length > 0);
  assert.equal(findForbiddenMatches(
    "fetch('http://localhost:3000/analyze')",
    contract.forbiddenPatterns,
  ).length, 0);
});

test("safety scanner rejects browser device-sensor APIs", () => {
  assert.ok(findForbiddenMatches(
    "window.addEventListener('devicemotion', handler)",
    contract.forbiddenPatterns,
  ).length > 0);
  assert.ok(findForbiddenMatches(
    "new Accelerometer({ frequency: 10 })",
    contract.forbiddenPatterns,
  ).length > 0);
});
