"use strict";

const {
  SEQUENCE_SCENARIOS,
  generateAllSequences,
  generateSequence,
} = require("./sequence-scenarios");
const { describeSequence } = require("./sequence-features");

const requestedScenario = process.argv[2];
if (requestedScenario && !SEQUENCE_SCENARIOS[requestedScenario]) {
  console.error(`Unknown sequence scenario "${requestedScenario}". Choose: ${Object.keys(SEQUENCE_SCENARIOS).join(", ")}`);
  process.exitCode = 1;
} else {
  const sequences = requestedScenario
    ? [generateSequence(requestedScenario)]
    : generateAllSequences();
  console.log(JSON.stringify({
    demoOnly: true,
    interpretation: "Descriptive synthetic trace features only; no severity, prediction, accuracy, or safety result is calculated.",
    summaries: sequences.map(describeSequence),
  }, null, 2));
}
