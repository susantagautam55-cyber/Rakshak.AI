"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { analyzeSequence, describeSequence, validateSequence } = require("../sequence-features");
const { generateSequence } = require("../sequence-scenarios");

function orientationMatrix({ roll, pitch, yaw }) {
  const [r, p, y] = [roll, pitch, yaw].map((degrees) => degrees * Math.PI / 180);
  const cr = Math.cos(r);
  const sr = Math.sin(r);
  const cp = Math.cos(p);
  const sp = Math.sin(p);
  const cy = Math.cos(y);
  const sy = Math.sin(y);
  return [
    [cy * cp, cy * sp * sr - sy * cr, cy * sp * cr + sy * sr],
    [sy * cp, sy * sp * sr + cy * cr, sy * sp * cr - cy * sr],
    [-sp, cp * sr, cp * cr],
  ];
}

function multiplyMatrices(left, right) {
  return left.map((row, rowIndex) => right[0].map((_, columnIndex) =>
    row.reduce((sum, value, innerIndex) =>
      sum + value * right[innerIndex][columnIndex],
    0),
  ));
}

function matrixToOrientation(matrix) {
  const pitch = Math.asin(Math.max(-1, Math.min(1, -matrix[2][0])));
  const roll = Math.atan2(matrix[2][1], matrix[2][2]);
  const yaw = Math.atan2(matrix[1][0], matrix[0][0]);
  return {
    roll: roll * 180 / Math.PI,
    pitch: pitch * 180 / Math.PI,
    yaw: yaw * 180 / Math.PI,
  };
}

function rotateVector(matrix, vector) {
  return matrix.map((row) =>
    row.reduce((sum, value, axis) => sum + value * vector[axis], 0),
  );
}

function rotateMount(sequence, mountingOrientation) {
  const mount = orientationMatrix(mountingOrientation);
  const rotated = structuredClone(sequence);
  for (const sample of rotated.samples) {
    const vector = rotateVector(mount, [
      sample.acceleration_mps2.x,
      sample.acceleration_mps2.y,
      sample.acceleration_mps2.z,
    ]);
    sample.acceleration_mps2 = { x: vector[0], y: vector[1], z: vector[2] };
    sample.orientation_degrees = matrixToOrientation(
      multiplyMatrices(mount, orientationMatrix(sample.orientation_degrees)),
    );
  }
  return rotated;
}

test("classifier and invariant features survive randomized 3D mounting rotations", () => {
  let state = 0x6d2b79f5;
  const randomAngle = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return -180 + state / 0x100000000 * 360;
  };
  const scenarios = {
    stagedImpact: "staged_impact_like_pattern",
    potholeBraking: "brief_impulse_with_deceleration_pattern",
    phoneDrop: "brief_rotation_like_pattern",
  };

  for (const [scenarioId, expectedPattern] of Object.entries(scenarios)) {
    const baseline = analyzeSequence(generateSequence(scenarioId));
    assert.equal(baseline.pattern, expectedPattern);
    for (let iteration = 0; iteration < 120; iteration++) {
      const mounting = {
        roll: randomAngle(),
        pitch: randomAngle(),
        yaw: randomAngle(),
      };
      const rotated = rotateMount(generateSequence(scenarioId), mounting);
      const result = analyzeSequence(rotated);

      assert.equal(result.pattern, expectedPattern, `${scenarioId}, rotation ${iteration}`);
      assert.ok(
        Math.abs(result.features.peakAccelerationMps2 - baseline.features.peakAccelerationMps2) < 0.01,
        `${scenarioId}, peak acceleration at rotation ${iteration}`,
      );
      assert.ok(
        Math.abs(result.features.peakJerkMps3 - baseline.features.peakJerkMps3) < 0.01,
        `${scenarioId}, jerk at rotation ${iteration}`,
      );
      assert.ok(
        Math.abs(
          result.features.persistentOrientationChangeDegrees -
          baseline.features.persistentOrientationChangeDegrees,
        ) < 0.1,
        `${scenarioId}, relative orientation at rotation ${iteration}: ` +
          `${result.features.persistentOrientationChangeDegrees} vs ` +
          `${baseline.features.persistentOrientationChangeDegrees}`,
      );
    }
  }
});

test("sequence validators and inspector reject non-monotonic, duplicate, and non-finite data", () => {
  const original = generateSequence("stagedImpact");
  const mutations = [
    (sequence) => { sequence.samples[20].time_ms = sequence.samples[19].time_ms; },
    (sequence) => { sequence.samples[20].time_ms = sequence.samples[19].time_ms - 1; },
    (sequence) => { sequence.samples[20].acceleration_mps2.x = NaN; },
    (sequence) => { sequence.samples[20].acceleration_mps2.y = Infinity; },
    (sequence) => { sequence.samples[20].speed_kph = -Infinity; },
    (sequence) => { sequence.samples[20].orientation_degrees.roll = NaN; },
  ];

  for (const mutate of mutations) {
    const invalid = structuredClone(original);
    mutate(invalid);
    assert.throws(() => validateSequence(invalid), TypeError);
    assert.throws(() => describeSequence(invalid), TypeError);
    assert.throws(() => analyzeSequence(invalid), TypeError);
  }
});

test("relative orientation remains stable across 360-degree yaw wraparound", () => {
  const sequence = generateSequence("stagedImpact");
  for (const sample of sequence.samples) {
    sample.orientation_degrees = { roll: 0, pitch: 0, yaw: 179 };
  }
  for (const sample of sequence.samples.slice(-20)) {
    sample.orientation_degrees.yaw = -179;
  }

  const result = analyzeSequence(sequence);
  assert.ok(Math.abs(result.features.persistentOrientationChangeDegrees - 2) < 0.01);
  assert.ok(result.features.peakOrientationExcursionDegrees < 2.01);
});
