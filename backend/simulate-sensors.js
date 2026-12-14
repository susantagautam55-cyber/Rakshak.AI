"use strict";

const { analyzeWithRules } = require("./analysis");
const { SCENARIOS } = require("./sensor-scenarios");

const requestedScenario = process.argv[2];
const selectedScenarios = requestedScenario
  ? [[requestedScenario, SCENARIOS[requestedScenario]]]
  : Object.entries(SCENARIOS);

if (selectedScenarios.some(([, scenario]) => !scenario)) {
  console.error(`Unknown scenario "${requestedScenario}". Choose: ${Object.keys(SCENARIOS).join(", ")}`);
  process.exitCode = 1;
} else {
  const results = selectedScenarios.map(([name, scenario]) => ({
    scenario: name,
    description: scenario.description,
    sensors: scenario.sensors,
    analysis: analyzeWithRules(scenario.sensors),
  }));
  console.log(JSON.stringify({
    demoOnly: true,
    automatedDispatch: false,
    confidenceNote: "Scores are unvalidated rule-match heuristics, not probabilities or medical assessments.",
    results,
  }, null, 2));
}
