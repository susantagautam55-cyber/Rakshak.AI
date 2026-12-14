"use strict";

const { analyzeWithRules, validateSensorReading } = require("./analysis");
const { measureNegativeSet, NEGATIVE_FIXTURES, SCENARIOS } = require("./sensor-scenarios");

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
    sensorReading: scenario.reading,
    analysis: analyzeWithRules(validateSensorReading(scenario.reading)),
  }));
  const negativeResults = NEGATIVE_FIXTURES.map((fixture) => ({
    scenario: fixture.id,
    category: fixture.category,
    analysis: analyzeWithRules(validateSensorReading(fixture.reading)),
  }));
  console.log(JSON.stringify({
    demoOnly: true,
    automatedDispatch: false,
    confidenceContext: "demonstration_only",
    confidenceNote: "Scores are unvalidated rule-match heuristics, not probabilities or medical assessments.",
    metricDefinition: "High-severity false positives count HIGH or CRITICAL results among the fixed synthetic negative fixtures. Manual-review rate is reported separately. Neither metric estimates real-world performance.",
    metrics: measureNegativeSet(negativeResults),
    results,
  }, null, 2));
}
