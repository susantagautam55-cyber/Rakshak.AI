"use strict";

const SCENARIOS = {
  collision: {
    description: "Simulated high-impact event with abrupt speed loss and high tilt.",
    sensors: { impactG: 17.4, speedBeforeKph: 88, speedAfterKph: 8, tiltDegrees: 68 },
  },
  hardBrake: {
    description: "Simulated hard braking without a strong impact.",
    sensors: { impactG: 1.8, speedBeforeKph: 90, speedAfterKph: 28, tiltDegrees: 3 },
  },
  sensorDrop: {
    description: "Simulated sensor drop while the vehicle is stationary.",
    sensors: { impactG: 18.2, speedBeforeKph: 0, speedAfterKph: 0, tiltDegrees: 87 },
  },
  pothole: {
    description: "Simulated road bump with little speed change.",
    sensors: { impactG: 6.4, speedBeforeKph: 45, speedAfterKph: 43, tiltDegrees: 7 },
  },
};

module.exports = { SCENARIOS };
