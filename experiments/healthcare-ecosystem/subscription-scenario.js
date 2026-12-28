"use strict";

function estimateSubscriptionScenario({ organizations, monthlyPrice, monthlyCostPerOrganization, monthlyFixedCost }) {
  const values = [organizations, monthlyPrice, monthlyCostPerOrganization, monthlyFixedCost];
  if (!values.every(value => Number.isSafeInteger(value) && value >= 0)) {
    throw new TypeError("Non-negative safe integers required");
  }
  const revenue = organizations * monthlyPrice;
  const variableCost = organizations * monthlyCostPerOrganization;
  const totalCost = variableCost + monthlyFixedCost;
  if (![revenue, variableCost, totalCost].every(Number.isSafeInteger)) {
    throw new RangeError("Scenario exceeds safe integer range");
  }
  const contributionPerOrganization = monthlyPrice - monthlyCostPerOrganization;
  const breakEvenOrganizations = monthlyFixedCost === 0 ? 0 :
    contributionPerOrganization > 0 ? Math.ceil(monthlyFixedCost / contributionPerOrganization) : null;
  return {
    revenue,
    variableCost,
    totalCost,
    monthlyBalance: revenue - totalCost,
    contributionPerOrganization,
    breakEvenOrganizations,
    isSimulated: true
  };
}

module.exports = { estimateSubscriptionScenario };
