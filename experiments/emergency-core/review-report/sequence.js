const { validateRun } = require('./report');

function sequence(runs) {
  if (!Array.isArray(runs) || runs.length > 100) {
    throw new Error('Expected up to 100 ordered synthetic runs');
  }
  const seen = new Set();
  const transitions = [];
  const pairs = [];

  for (const run of runs) {
    validateRun(run);
    if (seen.has(run.id)) throw new Error('Duplicate run identifier');
    seen.add(run.id);
  }

  for (let index = 1; index < runs.length; index++) {
    const previous = validateRun(runs[index - 1]);
    const current = validateRun(runs[index]);
    const fromRun = runs[index - 1].id;
    const toRun = runs[index].id;
    pairs.push({ fromRun, toRun });

    for (const id of [...previous.keys()].filter(key => current.has(key)).sort()) {
      const from = previous.get(id).status;
      const to = current.get(id).status;
      if (from === to) continue;
      const category = from === 'passed' && (to === 'failed' || to === 'blocked')
        ? 'regression'
        : to === 'passed' && (from === 'failed' || from === 'blocked' || from === 'not run')
          ? 'recovery'
          : 'other';
      transitions.push({ id, fromRun, toRun, from, to, category });
    }
  }

  const order = (a, b) => a.fromRun < b.fromRun ? -1 : a.fromRun > b.fromRun ? 1 :
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  transitions.sort(order);
  const counts = { regression: 0, recovery: 0, other: 0 };
  for (const transition of transitions) counts[transition.category]++;

  return {
    synthetic: true,
    runOrder: runs.map(run => run.id),
    pairCount: pairs.length,
    transitionCount: transitions.length,
    counts,
    transitions
  };
}

module.exports = { sequence };
