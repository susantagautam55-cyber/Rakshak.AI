"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  analyzeWithFallback,
  analyzeWithRules,
  parseGeminiAnalysis,
  validateSensorReading,
} = require("../analysis");
const { measureNegativeSet, SCENARIOS } = require("../sensor-scenarios");

function analyzeScenario(name) {
  return analyzeWithRules(validateSensorReading(SCENARIOS[name].reading));
}

for (const [name, expectedSeverity] of [
  ["collision", "CRITICAL"],
  ["hardBrake", "LOW"],
  ["sensorDrop", "REVIEW"],
  ["pothole", "REVIEW"],
]) {
  test(`${name} scenario produces the documented local-rule result`, () => {
    assert.equal(analyzeScenario(name).severity, expectedSeverity);
  });

  test(`${name} scenario falls back to the same result for malformed Gemini output`, async () => {
    const readings = validateSensorReading(SCENARIOS[name].reading);
    const rulesResult = analyzeWithRules(readings);
    const outcome = await analyzeWithFallback(readings, async () =>
      JSON.stringify({ severity: "DISPATCH", confidence: 1.5, reasoning: "" }),
    );

    assert.deepEqual(outcome.analysis, rulesResult);
    assert.equal(outcome.source, "rules_fallback");
    assert.match(outcome.fallbackReason, /expected analysis shape/);
  });
}

test("v1 sensor readings require an explicit simulated payload and derive impact from acceleration", () => {
  const readings = validateSensorReading(SCENARIOS.collision.reading);
  assert.ok(Math.abs(readings.impactG - 17.4) < 0.001);
  assert.equal(readings.speedBeforeKph, 88);
  assert.equal(readings.speedAfterKph, 8);
});

test("sensor readings reject unknown versions and non-simulated input", () => {
  assert.throws(
    () => validateSensorReading({ ...SCENARIOS.collision.reading, schema_version: 2 }),
    /schema_version must be 1/,
  );
  assert.throws(
    () => validateSensorReading({ ...SCENARIOS.collision.reading, is_simulated: false }),
    /Only simulated readings/,
  );
});

test("sensor readings reject invalid timestamps, vectors, and physical ranges", () => {
  assert.throws(
    () => validateSensorReading({ ...SCENARIOS.collision.reading, timestamp: "yesterday" }),
    /ISO 8601/,
  );
  assert.throws(
    () => validateSensorReading({
      ...SCENARIOS.collision.reading,
      acceleration_mps2: { x: 1, y: 0 },
    }),
    /acceleration_mps2.z/,
  );
  assert.throws(
    () => validateSensorReading({
      ...SCENARIOS.collision.reading,
      speed_kph: 400,
    }),
    /speed_kph must be between/,
  );
  assert.throws(
    () => validateSensorReading({
      ...SCENARIOS.collision.reading,
      patient_name: "Not part of this schema",
    }),
    /Unexpected sensor reading field/,
  );
  assert.throws(
    () => validateSensorReading({
      ...SCENARIOS.collision.reading,
      acceleration_mps2: { x: 1, y: 0, z: 0, location: "Not part of this schema" },
    }),
    /must contain only x, y, and z/,
  );
});

test("Gemini structured analysis accepts the documented shape and forces manual review", () => {
  const result = parseGeminiAnalysis(JSON.stringify({
    severity: "REVIEW",
    confidence: 0.6,
    reasoning: "An impact was detected; manual verification is appropriate.",
  }));
  assert.equal(result.severity, "REVIEW");
  assert.equal(result.recommendedAction, "MANUAL_REVIEW");
  assert.throws(
    () => parseGeminiAnalysis(JSON.stringify({
      severity: "REVIEW",
      confidence: 0.6,
      reasoning: "An impact was detected; manual verification is appropriate.",
      dispatch: true,
    })),
    /expected analysis shape/,
  );
});

test("Gemini failures use local rules and disclose the fallback source", async () => {
  const readings = validateSensorReading(SCENARIOS.hardBrake.reading);
  const outcome = await analyzeWithFallback(readings, async () => {
    throw new Error("simulated API failure");
  });
  assert.deepEqual(outcome.analysis, analyzeWithRules(readings));
  assert.equal(outcome.source, "rules_fallback");
  assert.equal(outcome.fallbackReason, "simulated API failure");
});

test("negative-set metric stays at zero high-severity false positives", () => {
  const results = Object.entries(SCENARIOS).map(([scenario, value]) => ({
    scenario,
    analysis: analyzeScenario(scenario),
  }));
  assert.deepEqual(measureNegativeSet(results), {
    negativeScenarioCount: 3,
    highSeverityFalsePositives: 0,
    highSeverityFalsePositiveRate: 0,
  });
});
