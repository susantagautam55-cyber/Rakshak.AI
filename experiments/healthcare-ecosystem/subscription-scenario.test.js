"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { estimateSubscriptionScenario } = require("./subscription-scenario");

const example = { organizations: 4, monthlyPrice: 1000, monthlyCostPerOrganization: 200, monthlyFixedCost: 2400 };

test("calculates a synthetic monthly subscription scenario", () => {
  assert.deepEqual(estimateSubscriptionScenario(example), {
    revenue: 4000,
    variableCost: 800,
    totalCost: 3200,
    monthlyBalance: 800,
    contributionPerOrganization: 800,
    breakEvenOrganizations: 3,
    isSimulated: true
  });
});

test("rounds break-even up and reports losses", () => {
  const result = estimateSubscriptionScenario({ ...example, organizations: 1, monthlyFixedCost: 2401 });
  assert.equal(result.breakEvenOrganizations, 4);
  assert.equal(result.monthlyBalance, -1601);
});

test("does not claim break-even with non-positive contribution", () => {
  assert.equal(estimateSubscriptionScenario({ ...example, monthlyPrice: 200 }).breakEvenOrganizations, null);
  assert.equal(estimateSubscriptionScenario({ ...example, monthlyPrice: 100 }).breakEvenOrganizations, null);
});

test("zero fixed costs need no organizations to cover fixed costs", () => {
  assert.equal(estimateSubscriptionScenario({ ...example, organizations: 0, monthlyFixedCost: 0 }).breakEvenOrganizations, 0);
});

test("rejects missing, negative, fractional and unsafe inputs", () => {
  for (const value of [undefined, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => estimateSubscriptionScenario({ ...example, organizations: value }), TypeError);
  }
  assert.throws(() => estimateSubscriptionScenario({ ...example, organizations: Number.MAX_SAFE_INTEGER }), RangeError);
});
