"use strict";

const {
  FORMAT_VERSION,
  SEQUENCE_FORMAT,
  SEQUENCE_LIMITATIONS,
  SEQUENCE_SCENARIOS,
} = require("./sequence-scenarios");

const ORIENTATION_AXES = ["roll", "pitch", "yaw"];
const SEQUENCE_KEYS = new Set([
  "sequence_format",
  "format_version",
  "is_simulated",
  "scenario_id",
  "scenario_label",
  "category",
  "description",
  "seed",
  "sample_rate_hz",
  "duration_seconds",
  "samples",
  "limitations",
]);
const SAMPLE_KEYS = new Set([
  "time_ms",
  "acceleration_mps2",
  "speed_kph",
  "orientation_degrees",
]);
const VECTOR_AXES = new Set(["x", "y", "z"]);
const ORIENTATION_AXIS_SET = new Set(ORIENTATION_AXES);

function validateSequence(sequence) {
  if (
    !sequence ||
    typeof sequence !== "object" ||
    Array.isArray(sequence) ||
    sequence.sequence_format !== SEQUENCE_FORMAT ||
    sequence.format_version !== FORMAT_VERSION ||
    sequence.is_simulated !== true ||
    Object.keys(sequence).some((key) => !SEQUENCE_KEYS.has(key)) ||
    !Number.isSafeInteger(sequence.sample_rate_hz) ||
    sequence.sample_rate_hz < 10 ||
    sequence.sample_rate_hz > 50 ||
    !Number.isSafeInteger(sequence.duration_seconds) ||
    sequence.duration_seconds < 1 ||
    sequence.duration_seconds > 30 ||
    !Number.isSafeInteger(sequence.seed) ||
    sequence.seed < 0 ||
    sequence.seed > 0xFFFFFFFF ||
    typeof sequence.scenario_id !== "string" ||
    sequence.scenario_id.length < 1 ||
    sequence.scenario_id.length > 64 ||
    !Object.hasOwn(SEQUENCE_SCENARIOS, sequence.scenario_id) ||
    typeof sequence.scenario_label !== "string" ||
    !["negative", "challenge"].includes(sequence.scenario_label) ||
    typeof sequence.category !== "string" ||
    sequence.category.length < 1 ||
    sequence.category.length > 64 ||
    typeof sequence.description !== "string" ||
    sequence.description.length > 300 ||
    typeof sequence.limitations !== "string" ||
    sequence.limitations.length > 500 ||
    !Array.isArray(sequence.samples) ||
    sequence.samples.length !== sequence.sample_rate_hz * sequence.duration_seconds
  ) {
    throw new TypeError("Expected a valid version-1 synthetic sensor sequence");
  }
  const expectedScenario = SEQUENCE_SCENARIOS[sequence.scenario_id];
  if (
    sequence.scenario_label !== expectedScenario.label ||
    sequence.category !== expectedScenario.category ||
    sequence.description !== expectedScenario.description ||
    sequence.limitations !== SEQUENCE_LIMITATIONS
  ) {
    throw new TypeError("Synthetic sequence metadata must match a generated scenario");
  }

  for (const [index, sample] of sequence.samples.entries()) {
    if (
      !sample ||
      typeof sample !== "object" ||
      Array.isArray(sample) ||
      Object.keys(sample).some((key) => !SAMPLE_KEYS.has(key)) ||
      !Number.isSafeInteger(sample.time_ms) ||
      sample.time_ms !== Math.round(index * 1000 / sequence.sample_rate_hz) ||
      !sample.acceleration_mps2 ||
      typeof sample.acceleration_mps2 !== "object" ||
      Array.isArray(sample.acceleration_mps2) ||
      Object.keys(sample.acceleration_mps2).some((axis) => !VECTOR_AXES.has(axis)) ||
      !Number.isFinite(sample.acceleration_mps2.x) ||
      !Number.isFinite(sample.acceleration_mps2.y) ||
      !Number.isFinite(sample.acceleration_mps2.z) ||
      Object.values(sample.acceleration_mps2).some((value) => Math.abs(value) > 500) ||
      !Number.isFinite(sample.speed_kph) ||
      sample.speed_kph < 0 ||
      sample.speed_kph > 350 ||
      !sample.orientation_degrees ||
      typeof sample.orientation_degrees !== "object" ||
      Array.isArray(sample.orientation_degrees) ||
      Object.keys(sample.orientation_degrees).some((axis) => !ORIENTATION_AXIS_SET.has(axis)) ||
      ORIENTATION_AXES.some((axis) =>
        !Number.isFinite(sample.orientation_degrees[axis]) ||
        Math.abs(sample.orientation_degrees[axis]) > 360,
      )
    ) {
      throw new TypeError(`Invalid synthetic sample at index ${index}`);
    }
  }
}

function circularDeltaDegrees(start, end) {
  return ((((end - start + 540) % 360) + 360) % 360) - 180;
}

function orientationMatrix(orientation) {
  const roll = orientation.roll * Math.PI / 180;
  const pitch = orientation.pitch * Math.PI / 180;
  const yaw = orientation.yaw * Math.PI / 180;
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);

  return [
    [cy * cp, cy * sp * sr - sy * cr, cy * sp * cr + sy * sr],
    [sy * cp, sy * sp * sr + cy * cr, sy * sp * cr - cy * sr],
    [-sp, cp * sr, cp * cr],
  ];
}

function rotateToWorldFrame(sample) {
  const matrix = orientationMatrix(sample.orientation_degrees);
  const vector = sample.acceleration_mps2;
  return [
    matrix[0][0] * vector.x + matrix[1][0] * vector.y + matrix[2][0] * vector.z,
    matrix[0][1] * vector.x + matrix[1][1] * vector.y + matrix[2][1] * vector.z,
    matrix[0][2] * vector.x + matrix[1][2] * vector.y + matrix[2][2] * vector.z,
  ];
}

function median(values) {
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

function describeSequence(sequence) {
  validateSequence(sequence);
  const first = sequence.samples[0];
  const last = sequence.samples[sequence.samples.length - 1];
  let peakAccelerationMagnitude = -Infinity;
  let peakAccelerationTimeMs = null;
  let speedAtPeakAccelerationKph = null;
  let peakJerkMps3 = 0;
  let peakJerkTimeMs = null;
  const worldAcceleration = sequence.samples.map(rotateToWorldFrame);
  const baselineSamples = worldAcceleration.slice(
    0,
    Math.min(sequence.sample_rate_hz, worldAcceleration.length),
  );
  const baselineAcceleration = [0, 1, 2].map((axis) =>
    median(baselineSamples.map((sample) => sample[axis])),
  );
  const dynamicAcceleration = worldAcceleration.map((sample) =>
    sample.map((value, axis) => value - baselineAcceleration[axis]),
  );

  for (const [index, sample] of sequence.samples.entries()) {
    const magnitude = Math.hypot(...dynamicAcceleration[index]);
    if (magnitude > peakAccelerationMagnitude) {
      peakAccelerationMagnitude = magnitude;
      peakAccelerationTimeMs = sample.time_ms;
      speedAtPeakAccelerationKph = sample.speed_kph;
    }
    if (index > 0) {
      const previous = dynamicAcceleration[index - 1];
      const elapsedSeconds = (sample.time_ms - sequence.samples[index - 1].time_ms) / 1000;
      const jerk = Math.hypot(...dynamicAcceleration[index].map((value, axis) =>
        value - previous[axis],
      )) / elapsedSeconds;
      if (jerk > peakJerkMps3) {
        peakJerkMps3 = jerk;
        peakJerkTimeMs = sample.time_ms;
      }
    }
  }

  return {
    scenario_id: sequence.scenario_id,
    scenario_label: sequence.scenario_label,
    sample_count: sequence.samples.length,
    duration_seconds: sequence.duration_seconds,
    sample_rate_hz: sequence.sample_rate_hz,
    peak_acceleration_mps2: Number(peakAccelerationMagnitude.toFixed(3)),
    peak_acceleration_time_ms: peakAccelerationTimeMs,
    speed_at_peak_acceleration_kph: speedAtPeakAccelerationKph,
    peak_jerk_mps3: Number(peakJerkMps3.toFixed(3)),
    peak_jerk_time_ms: peakJerkTimeMs,
    baseline_acceleration_mps2: Number(Math.hypot(...baselineAcceleration).toFixed(3)),
    acceleration_baseline_removed: true,
    initial_speed_kph: first.speed_kph,
    final_speed_kph: last.speed_kph,
    speed_change_kph: Number((last.speed_kph - first.speed_kph).toFixed(3)),
    orientation_change_degrees: Object.fromEntries(
      ORIENTATION_AXES.map((axis) => [
        axis,
        Number(circularDeltaDegrees(
          first.orientation_degrees[axis],
          last.orientation_degrees[axis],
        ).toFixed(2)),
      ]),
    ),
  };
}

function orientationDeltaDegrees(start, end) {
  const startMatrix = orientationMatrix(start);
  const endMatrix = orientationMatrix(end);
  const traceRelativeRotation = startMatrix.reduce((sum, row, rowIndex) =>
    sum + row.reduce((rowSum, value, columnIndex) =>
      rowSum + value * endMatrix[rowIndex][columnIndex],
    0),
  0);
  return Math.acos(Math.max(-1, Math.min(1, (traceRelativeRotation - 1) / 2))) *
    180 / Math.PI;
}

function analyzeSequence(sequence) {
  validateSequence(sequence);
  if (sequence.duration_seconds < 8) {
    return {
      pattern: "insufficient_context",
      features: null,
      limitation: "Short synthetic traces do not include enough post-event context for this heuristic.",
    };
  }

  const summary = describeSequence(sequence);
  const samples = sequence.samples;
  const baselineCount = sequence.sample_rate_hz;
  const tailCount = sequence.sample_rate_hz * 2;
  const baseline = samples.slice(0, baselineCount);
  const tail = samples.slice(-tailCount);
  const baselineSpeedKph = median(baseline.map(({ speed_kph }) => speed_kph));
  const finalSpeedKph = median(tail.map(({ speed_kph }) => speed_kph));
  const speedDropKph = Math.max(0, baselineSpeedKph - finalSpeedKph);
  const postPeak = samples.filter((sample) => sample.time_ms > summary.peak_acceleration_time_ms);
  const postPeakStillnessRatio = postPeak.length
    ? postPeak.filter(({ speed_kph }) => speed_kph <= 5).length / postPeak.length
    : 0;
  const baselineOrientation = samples[0].orientation_degrees;
  const persistentOrientationChangeDegrees = median(tail.map(({ orientation_degrees }) =>
    orientationDeltaDegrees(baselineOrientation, orientation_degrees),
  ));
  const peakOrientationExcursionDegrees = Math.max(...samples.map(({ orientation_degrees }) =>
    orientationDeltaDegrees(baselineOrientation, orientation_degrees),
  ));
  const features = {
    peakAccelerationMps2: summary.peak_acceleration_mps2,
    peakAccelerationTimeMs: summary.peak_acceleration_time_ms,
    peakJerkMps3: summary.peak_jerk_mps3,
    peakJerkTimeMs: summary.peak_jerk_time_ms,
    baselineAccelerationMps2: summary.baseline_acceleration_mps2,
    speedDropKph: Number(speedDropKph.toFixed(2)),
    postPeakStillnessRatio: Number(postPeakStillnessRatio.toFixed(3)),
    peakOrientationExcursionDegrees: Number(peakOrientationExcursionDegrees.toFixed(2)),
    persistentOrientationChangeDegrees: Number(persistentOrientationChangeDegrees.toFixed(2)),
  };
  let pattern = "ambiguous_motion_pattern";

  if (
    features.peakAccelerationMps2 >= 80 &&
    speedDropKph >= 25 &&
    postPeakStillnessRatio >= 0.5 &&
    persistentOrientationChangeDegrees >= 25
  ) {
    pattern = "staged_impact_like_pattern";
  } else if (
    features.peakAccelerationMps2 >= 45 &&
    peakOrientationExcursionDegrees >= 15 &&
    persistentOrientationChangeDegrees <= 12 &&
    speedDropKph < 15
  ) {
    pattern = "brief_rotation_like_pattern";
  } else if (features.peakAccelerationMps2 >= 15 && features.peakAccelerationMps2 < 80) {
    pattern = speedDropKph >= 15
      ? "brief_impulse_with_deceleration_pattern"
      : "brief_impulse_with_continued_speed_pattern";
  } else if (features.peakAccelerationMps2 < 8 && speedDropKph >= 15) {
    pattern = "sustained_deceleration_pattern";
  } else if (features.peakAccelerationMps2 < 8 && speedDropKph < 15) {
    pattern = "low_motion_pattern";
  }

  return {
    pattern,
    features,
    limitation: "Synthetic heuristic pattern only; not a crash, injury, severity, or dispatch determination.",
  };
}

module.exports = { analyzeSequence, describeSequence, validateSequence };
