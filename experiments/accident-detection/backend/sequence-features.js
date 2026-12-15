"use strict";

const { SEQUENCE_FORMAT, FORMAT_VERSION } = require("./sequence-scenarios");

const ORIENTATION_AXES = ["roll", "pitch", "yaw"];

function validateSequence(sequence) {
  if (
    !sequence ||
    typeof sequence !== "object" ||
    sequence.sequence_format !== SEQUENCE_FORMAT ||
    sequence.format_version !== FORMAT_VERSION ||
    sequence.is_simulated !== true ||
    !Array.isArray(sequence.samples) ||
    sequence.samples.length === 0
  ) {
    throw new TypeError("Expected a non-empty synthetic sensor sequence");
  }

  for (const [index, sample] of sequence.samples.entries()) {
    if (
      !Number.isFinite(sample?.time_ms) ||
      !sample.acceleration_mps2 ||
      !Number.isFinite(sample.acceleration_mps2.x) ||
      !Number.isFinite(sample.acceleration_mps2.y) ||
      !Number.isFinite(sample.acceleration_mps2.z) ||
      !Number.isFinite(sample.speed_kph) ||
      !sample.orientation_degrees ||
      ORIENTATION_AXES.some((axis) => !Number.isFinite(sample.orientation_degrees[axis]))
    ) {
      throw new TypeError(`Invalid synthetic sample at index ${index}`);
    }
  }
}

function circularDeltaDegrees(start, end) {
  return ((end - start + 540) % 360) - 180;
}

function describeSequence(sequence) {
  validateSequence(sequence);
  const first = sequence.samples[0];
  const last = sequence.samples[sequence.samples.length - 1];
  let peakAccelerationMagnitude = -Infinity;
  let peakAccelerationTimeMs = null;
  let speedAtPeakAccelerationKph = null;

  for (const sample of sequence.samples) {
    const magnitude = Math.hypot(
      sample.acceleration_mps2.x,
      sample.acceleration_mps2.y,
      sample.acceleration_mps2.z,
    );
    if (magnitude > peakAccelerationMagnitude) {
      peakAccelerationMagnitude = magnitude;
      peakAccelerationTimeMs = sample.time_ms;
      speedAtPeakAccelerationKph = sample.speed_kph;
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

module.exports = { describeSequence };
