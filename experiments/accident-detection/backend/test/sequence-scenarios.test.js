"use strict";

const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { validateSensorReading } = require("../analysis");
const {
  SEQUENCE_SCENARIOS,
  generateAllSequences,
  generateSequence,
} = require("../sequence-scenarios");

test("all sequence fixtures are deterministic synthetic traces with consistent timing", () => {
  const traces = generateAllSequences();
  assert.equal(traces.length, 6);
  for (const trace of traces) {
    assert.equal(trace.is_simulated, true);
    assert.equal(trace.sequence_format, "rakshak.synthetic-sensor-sequence");
    assert.equal(trace.format_version, 1);
    assert.equal(trace.samples.length, 100);
    assert.equal(trace.samples[0].time_ms, 0);
    assert.equal(trace.samples[1].time_ms, 100);
    assert.equal(trace.samples.at(-1).time_ms, 9900);
    assert.deepEqual(trace, generateSequence(trace.scenario_id));
    for (const sample of trace.samples) {
      assert.ok(Number.isFinite(sample.acceleration_mps2.x));
      assert.ok(Number.isFinite(sample.acceleration_mps2.y));
      assert.ok(Number.isFinite(sample.acceleration_mps2.z));
      assert.ok(sample.speed_kph >= 0);
      assert.ok(Number.isFinite(sample.orientation_degrees.roll));
      assert.ok(Number.isFinite(sample.orientation_degrees.pitch));
      assert.ok(Number.isFinite(sample.orientation_degrees.yaw));
    }
  }
});

test("sequence generator exposes the same API when loaded as a browser script", () => {
  const browserContext = vm.createContext({});
  const generatorPath = path.join(__dirname, "../sequence-scenarios.js");
  vm.runInContext(readFileSync(generatorPath, "utf8"), browserContext);

  const browserGenerator = browserContext.RakshakSequenceScenarios;
  assert.ok(browserGenerator);
  assert.deepEqual(
    JSON.parse(JSON.stringify(browserGenerator.generateSequence("pothole"))),
    generateSequence("pothole"),
  );
});

test("sequence scenarios include compound negatives and a separately labeled challenge", () => {
  assert.equal(SEQUENCE_SCENARIOS.potholeBraking.label, "negative");
  assert.equal(SEQUENCE_SCENARIOS.phoneDrop.label, "negative");
  assert.equal(SEQUENCE_SCENARIOS.stagedImpact.label, "challenge");
  assert.equal(generateSequence("potholeBraking").scenario_label, "negative");
});

test("trace seed controls both sensor noise and randomized device orientation", () => {
  const first = generateSequence("normalMotion", { seed: 1 });
  const repeated = generateSequence("normalMotion", { seed: 1 });
  const different = generateSequence("normalMotion", { seed: 2 });
  assert.deepEqual(first, repeated);
  assert.notDeepEqual(first.samples, different.samples);
  assert.notDeepEqual(
    first.samples[0].orientation_degrees,
    different.samples[0].orientation_degrees,
  );
  assert.notEqual(
    first.samples[0].acceleration_mps2.x,
    first.samples[1].acceleration_mps2.x,
  );
});

test("higher sampling rates preserve duration and resample event profiles", () => {
  const trace = generateSequence("pothole", { sampleRateHz: 50, durationSeconds: 30 });
  assert.equal(trace.samples.length, 1500);
  assert.equal(trace.samples[1].time_ms, 20);
  assert.equal(trace.samples.at(-1).time_ms, 29980);
  const peakAcceleration = Math.max(...trace.samples.map(({ acceleration_mps2 }) =>
    Math.hypot(acceleration_mps2.x, acceleration_mps2.y, acceleration_mps2.z),
  ));
  assert.ok(peakAcceleration > 20);
});

test("sequence format is not accepted as a version-1 API sensor reading", () => {
  assert.throws(
    () => validateSensorReading(generateSequence("normalMotion")),
    /Unexpected sensor reading field/,
  );
});

test("sequence generator bounds sampling duration and seed inputs", () => {
  for (const options of [
    { sampleRateHz: 9 },
    { sampleRateHz: 51 },
    { durationSeconds: 0 },
    { durationSeconds: 31 },
    { seed: -1 },
  ]) {
    assert.throws(() => generateSequence("normalMotion", options));
  }
  assert.throws(() => generateSequence("not-a-scenario"), /Unknown sequence scenario/);
});

test("staged impact profile has post-event stillness and persistent orientation change", () => {
  const trace = generateSequence("stagedImpact");
  const before = trace.samples[20];
  const after = trace.samples[90];
  const baselineOrientation = before.orientation_degrees;
  const endingOrientation = after.orientation_degrees;

  assert.ok(after.speed_kph < 2);
  assert.ok(Math.abs(endingOrientation.pitch - baselineOrientation.pitch) > 40);
  assert.ok(Math.abs(endingOrientation.roll - baselineOrientation.roll) > 10);
});
