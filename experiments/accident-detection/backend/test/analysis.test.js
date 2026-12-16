"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  analyzeWithFallback,
  analyzeWithRules,
  parseGeminiAnalysis,
  validateSensorReading,
} = require("../analysis");
const {
  measureNegativeSet,
  NEGATIVE_FIXTURES,
  SCENARIOS,
} = require("../sensor-scenarios");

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

test("snapshot validation rejects non-finite and malformed fuzzed readings", () => {
  const original = SCENARIOS.collision.reading;
  const mutations = [
    (reading) => { reading.acceleration_mps2.x = NaN; },
    (reading) => { reading.acceleration_mps2.y = Infinity; },
    (reading) => { reading.acceleration_mps2.z = -Infinity; },
    (reading) => { delete reading.acceleration_mps2.y; },
    (reading) => { reading.acceleration_mps2 = [1, 2, 3]; },
    (reading) => { reading.previous_speed_kph = -0.01; },
    (reading) => { reading.speed_kph = 350.01; },
    (reading) => { reading.tilt_degrees = NaN; },
    (reading) => { reading.timestamp = "2026-99-99T25:61:61Z"; },
  ];

  for (const mutate of mutations) {
    const candidate = structuredClone(original);
    mutate(candidate);
    assert.throws(
      () => validateSensorReading(candidate),
      (error) => error instanceof TypeError || error instanceof RangeError,
    );
  }
});

test("snapshot validator accepts speed boundary values", () => {
  for (const speedKph of [0, 350]) {
    const reading = {
      ...SCENARIOS.hardBrake.reading,
      previous_speed_kph: speedKph,
      speed_kph: speedKph,
    };
    assert.doesNotThrow(() => validateSensorReading(reading));
  }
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

test("Gemini LOW results do not recommend manual review", () => {
  const result = parseGeminiAnalysis(JSON.stringify({
    severity: "LOW",
    confidence: 0.9,
    reasoning: "The synthetic readings are below the review threshold.",
  }));
  assert.equal(result.recommendedAction, "NO_AUTOMATED_ACTION");
});

test("Gemini analysis accepts JSON wrapped in markdown fences", () => {
  const result = parseGeminiAnalysis([
    "```json",
    JSON.stringify({
      severity: "REVIEW",
      confidence: 0.6,
      reasoning: "An impact needs manual verification.",
    }),
    "```",
  ].join("\n"));
  assert.equal(result.severity, "REVIEW");
  assert.equal(result.recommendedAction, "MANUAL_REVIEW");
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

test("Gemini timeout, malformed JSON, and empty output all use the local-rule fallback", async (t) => {
  const readings = validateSensorReading(SCENARIOS.collision.reading);
  const rulesResult = analyzeWithRules(readings);
  const failures = [
    ["timeout", async () => { throw new Error("Gemini request timed out"); }],
    ["malformed JSON", async () => "{not valid JSON"],
    ["empty response", async () => ""],
  ];

  for (const [name, generateGeminiText] of failures) {
    await t.test(name, async () => {
      const outcome = await analyzeWithFallback(readings, generateGeminiText);
      assert.deepEqual(outcome.analysis, rulesResult);
      assert.equal(outcome.source, "rules_fallback");
      assert.ok(outcome.fallbackReason);
    });
  }
});

test("fixed negative fixture set reports known high-severity confounders and review load", () => {
  const results = NEGATIVE_FIXTURES.map((fixture) => ({
    scenario: fixture.id,
    category: fixture.category,
    analysis: analyzeWithRules(validateSensorReading(fixture.reading)),
  }));
  const metrics = measureNegativeSet(results);
  const fixtureIds = NEGATIVE_FIXTURES.map(({ id }) => id);

  assert.equal(NEGATIVE_FIXTURES.length, 25);
  assert.equal(new Set(fixtureIds).size, 25);
  assert.deepEqual(Object.keys(metrics.byCategory).sort(), [
    "hard_braking",
    "phone_drop",
    "pothole",
    "sensor_drop",
    "speed_bump",
  ]);
  assert.ok(Object.values(metrics.byCategory).every((category) => category.scenarioCount === 5));
  assert.equal(metrics.negativeScenarioCount, 25);
  assert.equal(metrics.highSeverityFalsePositives, 4);
  assert.equal(metrics.highSeverityFalsePositiveRate, 0.16);
  assert.equal(metrics.manualReviewCount, 18);
  assert.equal(metrics.manualReviewRate, 0.72);
  assert.equal(metrics.byCategory.speed_bump.highSeverityFalsePositives, 2);

  const falsePositiveNames = results
    .filter(({ analysis }) => analysis.severity === "HIGH" || analysis.severity === "CRITICAL")
    .map(({ scenario }) => scenario);
  assert.deepEqual(falsePositiveNames, [
    "pothole-braking-combined",
    "phone-drop-braking",
    "speed-bump-sharp",
    "speed-bump-high-speed",
  ]);
});
test("analyzeWithFallback returns rules when no Gemini generator is provided", async () => {
  const readings = { impactG: 14, speedBeforeKph: 60, speedAfterKph: 10, tiltDegrees: 60 };
  const outcome = await analyzeWithFallback(readings);
  assert.equal(outcome.source, "rules");
  assert.deepEqual(outcome.analysis, analyzeWithRules(readings));
});

test("analyzeWithFallback accepts Gemini when severity matches or escalates local rules", async () => {
  const readings = { impactG: 2, speedBeforeKph: 60, speedAfterKph: 20, tiltDegrees: 5 };
  const outcome = await analyzeWithFallback(readings, async () =>
    JSON.stringify({
      severity: "REVIEW",
      confidence: 0.71,
      reasoning: "Escalated for manual review due to abrupt deceleration.",
    })
  );

  assert.equal(outcome.source, "gemini");
  assert.equal(outcome.analysis.severity, "REVIEW");
  assert.equal(outcome.analysis.recommendedAction, "MANUAL_REVIEW");
});

test("analyzeWithFallback prevents Gemini from downgrading a local review candidate", async () => {
  const reviewCases = [
    { impactG: 14, speedBeforeKph: 60, speedAfterKph: 10, tiltDegrees: 60 },
    { impactG: 9, speedBeforeKph: 0, speedAfterKph: 0, tiltDegrees: 10 },
    { impactG: 6, speedBeforeKph: 30, speedAfterKph: 25, tiltDegrees: 10 },
  ];

  for (const readings of reviewCases) {
    const expected = analyzeWithRules(readings);

    const outcome = await analyzeWithFallback(readings, async () =>
      JSON.stringify({
        severity: "LOW",
        confidence: 0.92,
        reasoning: "False-negative downgrade attempt.",
      })
    );

    assert.equal(outcome.source, "rules_fallback");
    assert.deepEqual(outcome.analysis, expected);
    assert.equal(outcome.analysis.recommendedAction, "MANUAL_REVIEW");
    assert.match(outcome.fallbackReason, /cannot downgrade local rules/);
  }
});
test("analyzeWithFallback prevents Gemini from escalating a stationary drop beyond REVIEW", async () => {
  const readings = { impactG: 9, speedBeforeKph: 0, speedAfterKph: 0, tiltDegrees: 10 };
  const expected = analyzeWithRules(readings);

  for (const severity of ["HIGH", "CRITICAL"]) {
    const outcome = await analyzeWithFallback(readings, async () =>
      JSON.stringify({
        severity,
        confidence: 0.91,
        reasoning: "False-positive escalation attempt on a stationary drop.",
      })
    );

    assert.equal(outcome.source, "rules_fallback");
    assert.deepEqual(outcome.analysis, expected);
    assert.equal(outcome.analysis.severity, "REVIEW");
    assert.match(outcome.fallbackReason, /cannot escalate a stationary drop/);
  }
});

test("parseGeminiAnalysis enforces confidence bounds and reasoning length limit", () => {
  const boundaryOk = parseGeminiAnalysis(
    JSON.stringify({ severity: "LOW", confidence: 0, reasoning: "x".repeat(500) })
  );
  assert.equal(boundaryOk.confidence, 0);

  assert.throws(
    () =>
      parseGeminiAnalysis(
        JSON.stringify({ severity: "LOW", confidence: 1, reasoning: "x".repeat(501) })
      ),
    /expected analysis shape/
  );
});