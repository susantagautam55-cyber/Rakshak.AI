const fs = require('node:fs');
const { rollup } = require('./rollup');

function readRun(path) {
  const stat = fs.statSync(path);
  if (!stat.isFile() || stat.size > 2 * 1024 * 1024) {
    throw new Error('Expected a review JSON file of at most 2 MB');
  }
  return JSON.parse(fs.readFileSync(path, 'utf8'));
}

function format(result) {
  const lines = ['Synthetic review rollup', 'Runs: ' + result.runCount];
  for (const [status, count] of Object.entries(result.counts)) {
    lines.push(status + ': ' + count);
  }
  for (const run of result.runs) {
    lines.push('Run ' + run.id + ': ' + run.count + ' items');
  }
  for (const item of result.attention) {
    lines.push('Attention: ' + item.run + '/' + item.id + ' (' + item.status + ')' +
      (item.blocker ? ' — ' + item.blocker : ''));
  }
  lines.push('Synthetic observations only; not review approval.');
  return lines.join('\n');
}

if (require.main === module) {
  try {
    const paths = process.argv.slice(2);
    if (!paths.length || paths.length > 100) {
      throw new Error('Usage: node review-report/rollup-cli.js FILE [FILE ...]');
    }
    process.stdout.write(format(rollup(paths.map(readRun))) + '\n');
  } catch (error) {
    process.stderr.write(error.message + '\n');
    process.exitCode = 1;
  }
}

module.exports = { readRun, format };
