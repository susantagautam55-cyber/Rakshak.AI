const { validateRun } = require('./report');

function lintRun(run) {
  const items = validateRun(run);
  const issues = [];
  for (const [id, item] of items) {
    if ((item.status === 'passed' || item.status === 'failed') &&
        !(item.observed || '').trim()) {
      issues.push({
        id,
        status: item.status,
        rule: 'observation-required',
        message: 'A result marked passed or failed needs an observed result.'
      });
    }
    if (item.status === 'blocked' && !(item.blocker || '').trim()) {
      issues.push({
        id,
        status: item.status,
        rule: 'blocker-required',
        message: 'A blocked result needs a blocker explanation.'
      });
    }
  }
  issues.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 :
    a.rule < b.rule ? -1 : a.rule > b.rule ? 1 : 0);
  return {
    synthetic: true,
    runId: run.id,
    itemCount: items.size,
    issueCount: issues.length,
    issues
  };
}

module.exports = { lintRun };
