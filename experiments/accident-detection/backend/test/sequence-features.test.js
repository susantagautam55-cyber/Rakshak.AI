"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { analyzeSequence, describeSequence } = require("../sequence-features");
const { generateSequence, SEQUENCE_SCENARIOS } = require("../sequence-scenarios");

test("sequence inspector reports descriptive staged-impact features without a decision", () => {
  const trace = generateSequence("stagedImpact");
  const summary = describeSequence(trace);

  assert.equal(summary.scenario_label, "challenge");
  assert.equal(summary.sample_count, 100);
  assert.ok(summary.peak_acceleration_mps2 > 100);
  assert.ok(summary.peak_acceleration_time_ms >= 5000);
  assert.ok(summary.peak_acceleration_time_ms < 5200);
  assert.ok(summary.final_speed_kph < summary.initial_speed_kph);
  assert.ok(Math.abs(summary.orientation_change_degrees.pitch) > 40);
  assert.equal(Object.hasOwn(summary, "severity"), false);
  assert.equal(Object.hasOwn(summary, "prediction"), false);
});

test("sequence inspector distinguishes a brief bump from continued speed", () => {
  const summary = describeSequence(generateSequence("pothole"));
  assert.ok(summary.peak_acceleration_mps2 > 20);
  assert.ok(Math.abs(summary.speed_change_kph) < 2);
  assert.equal(summary.scenario_label, "negative");
});

test("sequence inspector rejects API snapshots and malformed trace samples", () => {
  assert.throws(
    () => describeSequence({ schema_version: 1, is_simulated: true }),
    /synthetic sensor sequence/,
  );
  const malformed = generateSequence("normalMotion");
  malformed.samples[3].orientation_degrees.pitch = NaN;
  assert.throws(() => describeSequence(malformed), /Invalid synthetic sample at index 3/);
});

test("sequence classifier separates the six constructed synthetic profiles", () => {
  const expectedPatterns = {
    normalMotion: "low_motion_pattern",
    hardBraking: "sustained_deceleration_pattern",
    pothole: "brief_impulse_with_continued_speed_pattern",
    potholeBraking: "brief_impulse_with_deceleration_pattern",
    phoneDrop: "brief_rotation_like_pattern",
    stagedImpact: "staged_impact_like_pattern",
  };

  assert.deepEqual(Object.keys(expectedPatterns).sort(), Object.keys(SEQUENCE_SCENARIOS).sort());
  for (const [scenarioId, expectedPattern] of Object.entries(expectedPatterns)) {
    const result = analyzeSequence(generateSequence(scenarioId));
    assert.equal(result.pattern, expectedPattern, scenarioId);
    assert.ok(Number.isFinite(result.features.peakAccelerationMps2));
    assert.equal(Object.hasOwn(result, "severity"), false);
    assert.equal(Object.hasOwn(result, "recommendedAction"), false);
  }
});

test("short sequence lacks sufficient post-event context for a pattern label", () => {
  const result = analyzeSequence(generateSequence("stagedImpact", { durationSeconds: 5 }));
  assert.equal(result.pattern, "insufficient_context");
  assert.equal(result.features, null);
});

test("sequence validation requires explicit simulation, exact timing, and bounded schema", () => {
  const original = generateSequence("normalMotion");
  const invalidCases = [
    { ...original, is_simulated: false },
    { ...original, unexpected: "field" },
    { ...original, description: "participant name or other untrusted text" },
    { ...original, samples: original.samples.slice(1) },
    {
      ...original,
      samples: original.samples.map((sample, index) =>
        index === 3 ? { ...sample, time_ms: sample.time_ms + 1 } : sample,
      ),
    },
  ];

  for (const sequence of invalidCases) {
    assert.throws(() => analyzeSequence(sequence));
  }
  const withExtraSampleField = structuredClone(original);
  withExtraSampleField.samples[0].patient_id = "not accepted";
  assert.throws(() => analyzeSequence(withExtraSampleField), /Invalid synthetic sample at index 0/);
});

test("classifier preserves constructed profile patterns across randomized seeds and sample settings", () => {
  const expectedPatterns = {
    normalMotion: "low_motion_pattern",
    hardBraking: "sustained_deceleration_pattern",
    pothole: "brief_impulse_with_continued_speed_pattern",
    potholeBraking: "brief_impulse_with_deceleration_pattern",
    phoneDrop: "brief_rotation_like_pattern",
    stagedImpact: "staged_impact_like_pattern",
  };
  let state = 45893;
  const random = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };

  for (const [scenarioId, expectedPattern] of Object.entries(expectedPatterns)) {
    for (let variation = 0; variation < 100; variation++) {
      const sequence = generateSequence(scenarioId, {
        seed: Math.floor(random() * 0x100000000),
        sampleRateHz: 10 + Math.floor(random() * 41),
        durationSeconds: 1 + Math.floor(random() * 30),
      });
      assert.equal(analyzeSequence(sequence).pattern,
        sequence.duration_seconds < 8 ? "insufficient_context" : expectedPattern,
        `${scenarioId}, randomized variation ${variation}`);
    }
  }
});
