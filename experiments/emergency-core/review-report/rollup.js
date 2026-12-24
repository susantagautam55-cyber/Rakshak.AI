const { validateRun } = require('./report');

function rollup(runs) {
  if (!Array.isArray(runs) || runs.length > 100) throw new Error('Expected up to 100 synthetic runs');
  const seen = new Set();
  const counts = { 'not run': 0, passed: 0, failed: 0, blocked: 0 };
  const attention = [];
  const summaries = [];
  for (const run of runs) {
    const items = validateRun(run);
    if (seen.has(run.id)) throw new Error('Duplicate run identifier');
    seen.add(run.id);
    const local = { 'not run': 0, passed: 0, failed: 0, blocked: 0 };
    for (const item of items.values()) {
      counts[item.status]++;
      local[item.status]++;
      if (item.status !== 'passed') {
        attention.push({ run: run.id, id: item.id, status: item.status, blocker: item.blocker || '' });
      }
    }
    summaries.push({ id: run.id, count: items.size, counts: local });
  }
  const byId = (a, b) => a < b ? -1 : a > b ? 1 : 0;
  summaries.sort((a, b) => byId(a.id, b.id));
  attention.sort((a, b) => byId(a.run, b.run) || byId(a.id, b.id));
  return { synthetic: true, runCount: runs.length, counts, runs: summaries, attention };
}

module.exports = { rollup };
