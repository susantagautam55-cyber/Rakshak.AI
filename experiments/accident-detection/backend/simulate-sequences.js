"use strict";

const {
  DEFAULT_DURATION_SECONDS,
  DEFAULT_SAMPLE_RATE_HZ,
  SEQUENCE_SCENARIOS,
  generateAllSequences,
  generateSequence,
} = require("./sequence-scenarios");

const requestedScenario = process.argv[2];
if (requestedScenario && !SEQUENCE_SCENARIOS[requestedScenario]) {
  console.error(`Unknown sequence scenario "${requestedScenario}". Choose: ${Object.keys(SEQUENCE_SCENARIOS).join(", ")}`);
  process.exitCode = 1;
} else {
  const sequences = requestedScenario
    ? [generateSequence(requestedScenario)]
    : generateAllSequences();
  console.log(JSON.stringify({
    dataset: "rakshak.synthetic-sensor-sequence",
    formatVersion: 1,
    isSimulated: true,
    sampleRateHz: DEFAULT_SAMPLE_RATE_HZ,
    durationSeconds: DEFAULT_DURATION_SECONDS,
    scenarioCount: sequences.length,
    limitations: "All traces, noise, orientations, speeds, and labels are synthetic assumptions, not measured hardware data or detector-performance evidence.",
    sequences,
  }, null, 2));
}
