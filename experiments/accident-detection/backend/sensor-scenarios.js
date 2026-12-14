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

const NEGATIVE_FIXTURE_SET_VERSION = 1;

const NEGATIVE_FIXTURES = [
  {
    id: "hard-brake-urban",
    category: "hard_braking",
    description: "Urban hard braking with a large speed change but modest impact.",
    impactG: 1.8, previousSpeedKph: 90, speedKph: 28, tiltDegrees: 3,
  },
  {
    id: "hard-brake-highway",
    category: "hard_braking",
    description: "Highway braking without a strong impact.",
    impactG: 2.4, previousSpeedKph: 110, speedKph: 55, tiltDegrees: 4,
  },
  {
    id: "hard-brake-stop",
    category: "hard_braking",
    description: "Abrupt stop in traffic with low tilt.",
    impactG: 3.2, previousSpeedKph: 60, speedKph: 0, tiltDegrees: 8,
  },
  {
    id: "hard-brake-downhill",
    category: "hard_braking",
    description: "Controlled downhill braking.",
    impactG: 1.1, previousSpeedKph: 70, speedKph: 25, tiltDegrees: 2,
  },
  {
    id: "hard-brake-gravel",
    category: "hard_braking",
    description: "Braking on a loose surface with moderate vibration.",
    impactG: 4.7, previousSpeedKph: 45, speedKph: 18, tiltDegrees: 11,
  },
  {
    id: "pothole-shallow",
    category: "pothole",
    description: "Shallow pothole with little speed change.",
    impactG: 2.4, previousSpeedKph: 50, speedKph: 48, tiltDegrees: 3,
  },
  {
    id: "pothole-rough-road",
    category: "pothole",
    description: "Repeated rough-road vibration.",
    impactG: 5.2, previousSpeedKph: 50, speedKph: 47, tiltDegrees: 4,
  },
  {
    id: "pothole-sharp",
    category: "pothole",
    description: "Single sharp pothole impact without major speed loss.",
    impactG: 7.5, previousSpeedKph: 40, speedKph: 37, tiltDegrees: 7,
  },
  {
    id: "pothole-braking-combined",
    category: "pothole",
    description: "Pothole impact coinciding with ordinary braking; deliberately tests a likely confounder.",
    impactG: 8.3, previousSpeedKph: 60, speedKph: 38, tiltDegrees: 10,
  },
  {
    id: "pothole-cobbled-road",
    category: "pothole",
    description: "Cobbled surface with several moderate jolts.",
    impactG: 5.8, previousSpeedKph: 30, speedKph: 28, tiltDegrees: 8,
  },
  {
    id: "sensor-drop-stationary",
    category: "sensor_drop",
    description: "Sensor dropped while the vehicle is stationary.",
    impactG: 18.2, previousSpeedKph: 0, speedKph: 0, tiltDegrees: 87,
  },
  {
    id: "sensor-drop-parked",
    category: "sensor_drop",
    description: "Sensor knocked while parked, with a moderate impact.",
    impactG: 12.5, previousSpeedKph: 0, speedKph: 0, tiltDegrees: 5,
  },
  {
    id: "sensor-drop-handled",
    category: "sensor_drop",
    description: "Sensor handled or dropped while stationary.",
    impactG: 9.1, previousSpeedKph: 0, speedKph: 0, tiltDegrees: 40,
  },
  {
    id: "sensor-drop-parked-tilt",
    category: "sensor_drop",
    description: "Parked sensor falls onto its side.",
    impactG: 14, previousSpeedKph: 0, speedKph: 0, tiltDegrees: 89,
  },
  {
    id: "sensor-drop-loose-mount",
    category: "sensor_drop",
    description: "Loose mount shifts while the vehicle continues moving.",
    impactG: 11, previousSpeedKph: 55, speedKph: 54, tiltDegrees: 75,
  },
  {
    id: "phone-drop-passenger",
    category: "phone_drop",
    description: "Passenger phone falls inside the vehicle.",
    impactG: 15, previousSpeedKph: 60, speedKph: 60, tiltDegrees: 90,
  },
  {
    id: "phone-drop-pocket",
    category: "phone_drop",
    description: "Phone falls from a pocket while moving.",
    impactG: 8.5, previousSpeedKph: 40, speedKph: 40, tiltDegrees: 50,
  },
  {
    id: "phone-drop-handheld",
    category: "phone_drop",
    description: "Handheld phone is knocked during normal travel.",
    impactG: 6.7, previousSpeedKph: 90, speedKph: 89, tiltDegrees: 30,
  },
  {
    id: "phone-drop-loose-seat",
    category: "phone_drop",
    description: "Phone slides off a loose seat while the vehicle keeps moving.",
    impactG: 13.2, previousSpeedKph: 72, speedKph: 70, tiltDegrees: 78,
  },
  {
    id: "phone-drop-braking",
    category: "phone_drop",
    description: "Phone impact coincides with ordinary braking.",
    impactG: 10.1, previousSpeedKph: 52, speedKph: 35, tiltDegrees: 12,
  },
  {
    id: "speed-bump-slow",
    category: "speed_bump",
    description: "Speed bump crossed slowly.",
    impactG: 4.1, previousSpeedKph: 25, speedKph: 22, tiltDegrees: 6,
  },
  {
    id: "speed-bump-moderate",
    category: "speed_bump",
    description: "Moderate speed bump at a cautious speed.",
    impactG: 6.2, previousSpeedKph: 40, speedKph: 35, tiltDegrees: 12,
  },
  {
    id: "speed-bump-sharp",
    category: "speed_bump",
    description: "Sharp bump with a speed reduction; challenges impact-only heuristics.",
    impactG: 8.2, previousSpeedKph: 50, speedKph: 33, tiltDegrees: 10,
  },
  {
    id: "speed-bump-rough-crossing",
    category: "speed_bump",
    description: "Rough crossing with a small speed change.",
    impactG: 7, previousSpeedKph: 32, speedKph: 28, tiltDegrees: 9,
  },
  {
    id: "speed-bump-high-speed",
    category: "speed_bump",
    description: "Large bump and deceleration; deliberately included as a hard negative case.",
    impactG: 10.2, previousSpeedKph: 72, speedKph: 48, tiltDegrees: 20,
  },
].map((fixture) => ({
  ...fixture,
  reading: makeSensorReading({
    name: fixture.id,
    impactG: fixture.impactG,
    previousSpeedKph: fixture.previousSpeedKph,
    speedKph: fixture.speedKph,
    tiltDegrees: fixture.tiltDegrees,
  }),
}));

function measureNegativeSet(results) {
  const byCategory = {};
  for (const result of results) {
    const category = result.category || "uncategorized";
    const summary = byCategory[category] || {
      scenarioCount: 0,
      highSeverityFalsePositives: 0,
      manualReviewCount: 0,
    };
    summary.scenarioCount++;
    if (result.analysis.severity === "HIGH" || result.analysis.severity === "CRITICAL") {
      summary.highSeverityFalsePositives++;
    }
    if (result.analysis.recommendedAction === "MANUAL_REVIEW") {
      summary.manualReviewCount++;
    }
    byCategory[category] = summary;
  }

  for (const summary of Object.values(byCategory)) {
    summary.highSeverityFalsePositiveRate = summary.scenarioCount
      ? summary.highSeverityFalsePositives / summary.scenarioCount
      : null;
    summary.manualReviewRate = summary.scenarioCount
      ? summary.manualReviewCount / summary.scenarioCount
      : null;
  }

  const highSeverityFalsePositives = results.filter((result) =>
    result.analysis.severity === "HIGH" || result.analysis.severity === "CRITICAL",
  ).length;
  const manualReviewCount = results.filter((result) =>
    result.analysis.recommendedAction === "MANUAL_REVIEW",
  ).length;

  return {
    fixtureSetVersion: NEGATIVE_FIXTURE_SET_VERSION,
    negativeScenarioCount: results.length,
    highSeverityFalsePositives,
    highSeverityFalsePositiveRate: results.length
      ? highSeverityFalsePositives / results.length
      : null,
    manualReviewCount,
    manualReviewRate: results.length ? manualReviewCount / results.length : null,
    byCategory,
  };
}

module.exports = {
  makeSensorReading,
  measureNegativeSet,
  NEGATIVE_FIXTURE_SET_VERSION,
  NEGATIVE_FIXTURES,
  SCENARIOS,
};
