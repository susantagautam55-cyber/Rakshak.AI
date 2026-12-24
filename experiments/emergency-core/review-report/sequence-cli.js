const fs = require('node:fs');
const { sequence } = require('./sequence');

function readRun(path) {
  const stat = fs.statSync(path);
  if (!stat.isFile() || stat.size > 2 * 1024 * 1024) {
    throw new Error('Expected a review JSON file of at most 2 MB');
  }
  return JSON.parse(fs.readFileSync(path, 'utf8'));
}

function format(result) {
  const lines = [
    'Synthetic review sequence',
    'Run order: ' + (result.runOrder.join(' -> ') || '(none)'),
    'Adjacent pairs: ' + result.pairCount,
    'Transitions: ' + result.transitionCount,
    'Regressions: ' + result.counts.regression,
    'Recoveries: ' + result.counts.recovery,
    'Other changes: ' + result.counts.other
  ];
  for (const item of result.transitions) {
    lines.push(item.fromRun + ' -> ' + item.toRun + ': ' + item.id + ' ' +
      item.from + ' -> ' + item.to + ' (' + item.category + ')');
  }
  lines.push('Missing items are not treated as unchanged or passed.');
  lines.push('Synthetic observations only; not review approval.');
  return lines.join('\n');
}

if (require.main === module) {
  try {
    const paths = process.argv.slice(2);
    if (paths.length < 2 || paths.length > 100) {
      throw new Error('Usage: node review-report/sequence-cli.js FIRST.json SECOND.json [MORE.json ...]');
    }
    process.stdout.write(format(sequence(paths.map(readRun))) + '\n');
  } catch (error) {
    process.stderr.write(error.message + '\n');
    process.exitCode = 1;
  }
}

module.exports = { readRun, format };
