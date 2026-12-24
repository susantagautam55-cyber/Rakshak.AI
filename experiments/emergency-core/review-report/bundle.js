const { validateRun } = require('./report');
const { coverage } = require('./coverage');
const { sequence } = require('./sequence');
const { lintRun } = require('./evidence');

function analyzeRuns(runs) {
  if (!Array.isArray(runs) || runs.length > 100) {
    throw new Error('Expected up to 100 synthetic runs');
  }

  const statusCounts = {
    'not run': 0,
    passed: 0,
    failed: 0,
    blocked: 0
  };
  let itemObservationCount = 0;
  const runSummaries = [];
  const evidence = [];

  for (const run of runs) {
    const items = validateRun(run);
    const counts = {
      'not run': 0,
      passed: 0,
      failed: 0,
      blocked: 0
    };

    for (const item of items.values()) {
      counts[item.status]++;
      statusCounts[item.status]++;
      itemObservationCount++;
    }

    const review = lintRun(run);
    runSummaries.push({
      runId: run.id,
      itemCount: items.size,
      statusCounts: counts,
      evidenceIssueCount: review.issueCount
    });
    evidence.push(review);
  }

  const coverageReport = coverage(runs);
  const sequenceReport = sequence(runs);

  return {
    synthetic: true,
    runCount: runs.length,
    itemObservationCount,
    statusCounts,
    evidenceIssueCount: evidence.reduce((total, result) => total + result.issueCount, 0),
    runs: runSummaries,
    coverage: coverageReport,
    sequence: sequenceReport
  };
}

module.exports = { analyzeRuns };
