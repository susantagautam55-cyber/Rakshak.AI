"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { analyzeWithRules, normalizeSensorPayload, parseGeminiAnalysis } = require("../analysis");
const { SCENARIOS } = require("../sensor-scenarios");

test("the simulated collision pattern requires manual review", () => {
  const result = analyzeWithRules(SCENARIOS.collision.sensors);
  assert.equal(result.severity, "CRITICAL");
  assert.equal(result.recommendedAction, "MANUAL_REVIEW");
});

test("hard braking without impact is not classified as a collision", () => {
  const result = analyzeWithRules(SCENARIOS.hardBrake.sensors);
  assert.equal(result.severity, "LOW");
  assert.equal(result.recommendedAction, "NO_AUTOMATED_ACTION");
});

test("a stationary sensor drop is reviewed, not escalated to critical", () => {
  const result = analyzeWithRules(SCENARIOS.sensorDrop.sensors);
  assert.equal(result.severity, "REVIEW");
  assert.equal(result.recommendedAction, "MANUAL_REVIEW");
});

test("a pothole-like impact without speed loss is flagged for review only", () => {
  const result = analyzeWithRules(SCENARIOS.pothole.sensors);
  assert.equal(result.severity, "REVIEW");
});

test("legacy sensor fields remain accepted without inferring a speed drop", () => {
  const readings = normalizeSensorPayload({ impact: 14.2, speed: 88, tilt: 90 });
  assert.equal(readings.speedBeforeKph, 88);
  assert.equal(readings.speedAfterKph, 88);
  assert.equal(analyzeWithRules(readings).severity, "REVIEW");
});

test("out-of-range sensor data is rejected", () => {
  assert.throws(
    () => normalizeSensorPayload({ impactG: 120, speedBeforeKph: 80, speedAfterKph: 0, tiltDegrees: 90 }),
    /impactG must be between/,
  );
});

test("Gemini structured analysis accepts the documented shape", () => {
  const result = parseGeminiAnalysis(JSON.stringify({
    severity: "REVIEW",
    confidence: 0.6,
    reasoning: "An impact was detected; manual verification is appropriate.",
  }));
  assert.equal(result.severity, "REVIEW");
  assert.equal(result.recommendedAction, "MANUAL_REVIEW");
});

test("invalid Gemini output is rejected for rule-based fallback", () => {
  assert.throws(() => parseGeminiAnalysis("not json"), /valid JSON/);
  assert.throws(() => parseGeminiAnalysis(JSON.stringify({
    severity: "DISPATCH",
    confidence: 1.4,
    reasoning: "Unknown severity and invalid confidence.",
  })), /expected analysis shape/);
});
