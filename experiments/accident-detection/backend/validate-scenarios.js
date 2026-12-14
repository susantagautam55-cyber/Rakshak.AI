"use strict";

const { analyzeWithRules, validateSensorReading } = require("./analysis");
const {
  measureNegativeSet,
  NEGATIVE_FIXTURE_SET_VERSION,
  NEGATIVE_FIXTURES,
} = require("./sensor-scenarios");

const results = NEGATIVE_FIXTURES.map((fixture) => ({
  scenario: fixture.id,
  category: fixture.category,
  description: fixture.description,
  analysis: analyzeWithRules(validateSensorReading(fixture.reading)),
}));

const metrics = measureNegativeSet(results);
const falsePositives = results
  .filter(({ analysis }) => analysis.severity === "HIGH" || analysis.severity === "CRITICAL")
  .map(({ scenario, category, analysis }) => ({ scenario, category, severity: analysis.severity }));

console.log(JSON.stringify({
  demoOnly: true,
  dataset: {
    name: "fixed-synthetic-negative-fixtures",
    version: NEGATIVE_FIXTURE_SET_VERSION,
    cases: NEGATIVE_FIXTURES.length,
    categories: [...new Set(NEGATIVE_FIXTURES.map(({ category }) => category))],
    limitations: "Hand-authored synthetic fixtures are regression cases, not independent observations or evidence of real-world detector performance.",
  },
  metrics,
  highSeverityFalsePositiveScenarios: falsePositives,
}, null, 2));
