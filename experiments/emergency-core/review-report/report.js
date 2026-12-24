const statuses = new Set(['not run', 'passed', 'failed', 'blocked']);

function validateRun(run) {
  if (!run || run.version !== 1 || run.synthetic !== true ||
      typeof run.id !== 'string' || !run.id.trim() ||
      !Array.isArray(run.items) || run.items.length > 1000) {
    throw new Error('Expected a version 1 synthetic review run');
  }
  const items = new Map();
  for (const item of run.items) {
    if (!item || typeof item.id !== 'string' || !item.id.trim() ||
        !statuses.has(item.status) || items.has(item.id)) {
      throw new Error('Invalid or duplicate review item');
    }
    for (const field of ['expected', 'observed', 'blocker']) {
      if (item[field] !== undefined && typeof item[field] !== 'string') {
        throw new Error('Invalid review item text');
      }
    }
    items.set(item.id, item);
  }
  return items;
}

function summarize(run) {
  const items = validateRun(run);
  const counts = Object.fromEntries([...statuses].map(status => [status, 0]));
  const lines = ['Synthetic review run: ' + run.id];
  for (const id of [...items.keys()].sort()) {
    const item = items.get(id);
    counts[item.status]++;
    lines.push(id + ': ' + item.status);
    for (const field of ['expected', 'observed', 'blocker']) {
      if (item[field]) lines.push('  ' + field + ': ' + item[field]);
    }
  }
  lines.push('Counts: ' + [...statuses].map(s => s + '=' + counts[s]).join(', '));
  return lines.join('\n');
}

function compare(before, after) {
  const a = validateRun(before);
  const b = validateRun(after);
  if (before.id === after.id) throw new Error('Run identifiers must differ');
  const lines = ['Synthetic comparison: ' + before.id + ' -> ' + after.id];
  for (const id of [...new Set([...a.keys(), ...b.keys()])].sort()) {
    if (!a.has(id)) lines.push(id + ': added (' + b.get(id).status + ')');
    else if (!b.has(id)) lines.push(id + ': removed (' + a.get(id).status + ')');
    else {
      const x = a.get(id), y = b.get(id);
      const changed = ['status', 'expected', 'observed', 'blocker']
        .filter(field => (x[field] || '') !== (y[field] || ''));
      if (changed.length) {
        lines.push(id + ': changed');
        for (const field of changed) {
          lines.push('  ' + field + ': ' + JSON.stringify(x[field] || '') +
            ' -> ' + JSON.stringify(y[field] || ''));
        }
      } else lines.push(id + ': unchanged (' + x.status + ')');
    }
  }
  return lines.join('\n');
}

module.exports = { validateRun, summarize, compare };
