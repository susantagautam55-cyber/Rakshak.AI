const { validateRun } = require('./report');

function coverage(runs) {
  if (!Array.isArray(runs) || runs.length > 100) throw new Error('Expected up to 100 synthetic runs');
  const seen = new Set();
  const rows = new Map();
  for (const run of runs) {
    const items = validateRun(run);
    if (seen.has(run.id)) throw new Error('Duplicate run identifier');
    seen.add(run.id);
    for (const [id, item] of items) {
      if (!rows.has(id)) rows.set(id, new Map());
      rows.get(id).set(run.id, item.status);
    }
  }
  const runsSorted = [...seen].sort();
  return {
    synthetic: true,
    runs: runsSorted,
    items: [...rows.keys()].sort().map(id => ({
      id,
      observations: runsSorted.map(run => ({
        run,
        status: rows.get(id).get(run) || null
      }))
    }))
  };
}

module.exports = { coverage };
