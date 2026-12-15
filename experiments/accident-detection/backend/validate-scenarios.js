"use strict";

const assert = require("node:assert/strict");
const { analyzeWithRules, validateSensorReading } = require("./analysis");
const {
  measureNegativeSet,
  NEGATIVE_FIXTURE_SET_VERSION,
  NEGATIVE_FIXTURES,
  SCENARIOS,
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

const expectedFalsePositives = [
  "pothole-braking-combined",
  "phone-drop-braking",
  "speed-bump-sharp",
  "speed-bump-high-speed",
];
assert.equal(NEGATIVE_FIXTURES.length, 25, "Review the negative fixture-set size before updating its baseline");
assert.equal(metrics.highSeverityFalsePositives, expectedFalsePositives.length,
  "High-severity negative results changed; review the synthetic baseline before updating it");
assert.equal(metrics.manualReviewCount, 18,
  "Manual-review negative results changed; review the synthetic baseline before updating it");
assert.deepEqual(falsePositives.map(({ scenario }) => scenario), expectedFalsePositives,
  "High-severity negative scenarios changed; review the synthetic baseline before updating it");

const constructedChallenge = {
  scenario: "collision",
  category: "constructed_positive_challenge",
  analysis: analyzeWithRules(validateSensorReading(SCENARIOS.collision.reading)),
};
assert.equal(constructedChallenge.analysis.severity, "CRITICAL",
  "The constructed collision challenge changed; review the synthetic baseline before updating it");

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
  constructedChallenge: {
    ...constructedChallenge,
    limitation: "One constructed synthetic challenge, not a recall estimate.",
  },
  highSeverityFalsePositiveScenarios: falsePositives,
}, null, 2));
