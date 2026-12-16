"use strict";

const { analyzeSequence } = require("./sequence-features");
const { generateSequence, SEQUENCE_SCENARIOS } = require("./sequence-scenarios");

const SEEDS = Array.from({ length: 10 }, (_, index) => 100003 + index * 7919);
const SAMPLE_RATES_HZ = [10, 25, 50];

const summary = {};

for (const scenarioId of Object.keys(SEQUENCE_SCENARIOS)) {
  const patternCounts = {};
  let minPeakAccel = Infinity;
  let maxPeakAccel = -Infinity;

  for (const sampleRateHz of SAMPLE_RATES_HZ) {
    for (const seed of SEEDS) {
      const trace = generateSequence(scenarioId, { sampleRateHz, seed });
      const result = analyzeSequence(trace);
      patternCounts[result.pattern] = (patternCounts[result.pattern] || 0) + 1;
      if (result.features) {
        minPeakAccel = Math.min(minPeakAccel, result.features.peak_acceleration_mps2);
        maxPeakAccel = Math.max(maxPeakAccel, result.features.peak_acceleration_mps2);
      }
    }
  }

  summary[scenarioId] = {
    totalRuns: SEEDS.length * SAMPLE_RATES_HZ.length,
    patternCounts,
    peakAccelerationMps2Range: [Number(minPeakAccel.toFixed(2)), Number(maxPeakAccel.toFixed(2))],
  };
}

console.log(JSON.stringify({
  syntheticOnly: true,
  sampleRatesHz: SAMPLE_RATES_HZ,
  seedsPerRate: SEEDS.length,
  limitation: "Synthetic sensitivity sweep only; measures rule stability on constructed profiles, not real-world accuracy.",
  summary,
}, null, 2));