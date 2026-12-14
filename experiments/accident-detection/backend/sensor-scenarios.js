"use strict";

const GRAVITY_MPS2 = 9.80665;
const FIXED_TIMESTAMP = "2026-01-01T00:00:00.000Z";

function makeSensorReading({ name, impactG, previousSpeedKph, speedKph, tiltDegrees }) {
  return {
    schema_version: 1,
    timestamp: FIXED_TIMESTAMP,
    acceleration_mps2: { x: impactG * GRAVITY_MPS2, y: 0, z: 0 },
    previous_speed_kph: previousSpeedKph,
    speed_kph: speedKph,
    tilt_degrees: tiltDegrees,
    source_id: `simulation:${name}`,
    is_simulated: true,
  };
}

const SCENARIOS = {
  collision: {
    description: "Simulated high-impact event with abrupt speed loss and high tilt.",
    reading: makeSensorReading({
      name: "collision",
      impactG: 17.4,
      previousSpeedKph: 88,
      speedKph: 8,
      tiltDegrees: 68,
    }),
  },
  hardBrake: {
    description: "Simulated hard braking without a strong impact.",
    reading: makeSensorReading({
      name: "hard-brake",
      impactG: 1.8,
      previousSpeedKph: 90,
      speedKph: 28,
      tiltDegrees: 3,
    }),
  },
  sensorDrop: {
    description: "Simulated sensor drop while the vehicle is stationary.",
    reading: makeSensorReading({
      name: "sensor-drop",
      impactG: 18.2,
      previousSpeedKph: 0,
      speedKph: 0,
      tiltDegrees: 87,
    }),
  },
  pothole: {
    description: "Simulated road bump with little speed change.",
    reading: makeSensorReading({
      name: "pothole",
      impactG: 6.4,
      previousSpeedKph: 45,
      speedKph: 43,
      tiltDegrees: 7,
    }),
  },
};

const NEGATIVE_SCENARIOS = ["hardBrake", "sensorDrop", "pothole"];

function measureNegativeSet(results) {
  const negativeResults = results.filter((result) => NEGATIVE_SCENARIOS.includes(result.scenario));
  const highSeverityFalsePositives = negativeResults.filter((result) =>
    result.analysis.severity === "HIGH" || result.analysis.severity === "CRITICAL",
  ).length;

  return {
    negativeScenarioCount: negativeResults.length,
    highSeverityFalsePositives,
    highSeverityFalsePositiveRate: negativeResults.length
      ? highSeverityFalsePositives / negativeResults.length
      : null,
  };
}

module.exports = { makeSensorReading, measureNegativeSet, NEGATIVE_SCENARIOS, SCENARIOS };
