"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { describeSequence } = require("../sequence-features");
const { generateSequence } = require("../sequence-scenarios");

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
