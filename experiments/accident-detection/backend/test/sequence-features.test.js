"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { benchmarkSequence } = require("../benchmark-sequence");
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
  assert.ok(summary.peak_jerk_mps3 > 0);
  assert.equal(summary.acceleration_baseline_removed, true);
  assert.ok(summary.final_speed_kph < summary.initial_speed_kph);
  assert.ok(Math.abs(summary.orientation_change_degrees.pitch) > 40);
  assert.equal(Object.hasOwn(summary, "severity"), false);
  assert.equal(Object.hasOwn(summary, "prediction"), false);
});

test("world-frame features subtract a changing gravity baseline before measuring impact and jerk", () => {
  const trace = generateSequence("stagedImpact");
  const original = describeSequence(trace);
  const withGravity = structuredClone(trace);

  for (const sample of withGravity.samples) {
    const { roll, pitch, yaw } = sample.orientation_degrees;
    const rollRadians = roll * Math.PI / 180;
    const pitchRadians = pitch * Math.PI / 180;
    const yawRadians = yaw * Math.PI / 180;
    const gravityDevice = [
      Math.cos(yawRadians) * Math.sin(pitchRadians) * Math.cos(rollRadians) +
        Math.sin(yawRadians) * Math.sin(rollRadians),
      Math.sin(yawRadians) * Math.sin(pitchRadians) * Math.cos(rollRadians) -
        Math.cos(yawRadians) * Math.sin(rollRadians),
      Math.cos(pitchRadians) * Math.cos(rollRadians),
    ].map((axis) => axis * 9.80665);

    sample.acceleration_mps2.x += gravityDevice[0];
    sample.acceleration_mps2.y += gravityDevice[1];
    sample.acceleration_mps2.z += gravityDevice[2];
  }

  const corrected = describeSequence(withGravity);
  assert.ok(Math.abs(corrected.peak_acceleration_mps2 - original.peak_acceleration_mps2) < 2);
  assert.ok(Math.abs(corrected.peak_jerk_mps3 - original.peak_jerk_mps3) < 40);
  assert.ok(corrected.baseline_acceleration_mps2 > 9);
  assert.equal(analyzeSequence(withGravity).pattern, "staged_impact_like_pattern");
});

test("world-frame impact and jerk features are invariant to a fixed mounting yaw", () => {
  const trace = generateSequence("stagedImpact");
  const original = describeSequence(trace);
  const mounted = structuredClone(trace);
  const mountingYawRadians = 53 * Math.PI / 180;
  const cosine = Math.cos(mountingYawRadians);
  const sine = Math.sin(mountingYawRadians);

  for (const sample of mounted.samples) {
    const { x, y } = sample.acceleration_mps2;
    sample.acceleration_mps2.x = cosine * x - sine * y;
    sample.acceleration_mps2.y = sine * x + cosine * y;
    sample.orientation_degrees.yaw += 53;
  }

  const rotated = describeSequence(mounted);
  assert.ok(Math.abs(rotated.peak_acceleration_mps2 - original.peak_acceleration_mps2) < 0.01);
  assert.ok(Math.abs(rotated.peak_jerk_mps3 - original.peak_jerk_mps3) < 0.01);
  assert.equal(analyzeSequence(mounted).pattern, "staged_impact_like_pattern");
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

test("sequence validation rejects fuzzed malformed axes, values, and timestamps without leaking errors", () => {
  const original = generateSequence("normalMotion");
  const mutations = [
    (sequence) => { sequence.samples[0].time_ms = -1; },
    (sequence) => { sequence.samples[1].time_ms = sequence.samples[0].time_ms; },
    (sequence) => { sequence.samples[2].time_ms = Infinity; },
    (sequence) => { sequence.samples[3].acceleration_mps2.x = NaN; },
    (sequence) => { sequence.samples[4].acceleration_mps2.y = -Infinity; },
    (sequence) => { delete sequence.samples[5].acceleration_mps2.z; },
    (sequence) => { sequence.samples[6].speed_kph = -0.01; },
    (sequence) => { sequence.samples[7].speed_kph = 350.01; },
    (sequence) => { sequence.samples[8].orientation_degrees.roll = NaN; },
    (sequence) => { sequence.samples[9].orientation_degrees = []; },
  ];

  for (const mutate of mutations) {
    const candidate = structuredClone(original);
    mutate(candidate);
    assert.throws(() => analyzeSequence(candidate), TypeError);
  }
});

test("sequence validator accepts speed boundary values", () => {
  for (const speedKph of [0, 350]) {
    const sequence = generateSequence("normalMotion");
    sequence.samples[0].speed_kph = speedKph;
    assert.doesNotThrow(() => analyzeSequence(sequence));
  }
});

test("offline performance benchmark measures the maximum supported trace without networking", () => {
  const result = benchmarkSequence(5);
  assert.equal(result.sequence.sampleRateHz, 50);
  assert.equal(result.sequence.durationSeconds, 30);
  assert.equal(result.sequence.sampleCount, 1500);
  assert.equal(result.iterations, 5);
  assert.ok(result.latencyMs.min >= 0);
  assert.ok(result.latencyMs.p95 >= result.latencyMs.min);
  assert.equal(typeof result.heapDeltaBytes, "number");
  assert.match(result.limitations, /not device, production, or detector-performance evidence/);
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
