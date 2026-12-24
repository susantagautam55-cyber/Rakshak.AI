const fs = require('node:fs');
const { coverage } = require('./coverage');

function readRun(path) {
  const stat = fs.statSync(path);
  if (!stat.isFile() || stat.size > 2 * 1024 * 1024) {
    throw new Error('Expected a review JSON file of at most 2 MB');
  }
  return JSON.parse(fs.readFileSync(path, 'utf8'));
}

function format(result) {
  const lines = ['Synthetic review coverage', 'Runs: ' + result.runs.length];
  for (const item of result.items) {
    const observations = item.observations
      .map(entry => entry.run + '=' + (entry.status === null ? 'missing' : entry.status))
      .join(', ');
    lines.push(item.id + ': ' + observations);
  }
  lines.push('Synthetic observations only; not review approval.');
  return lines.join('\n');
}

if (require.main === module) {
  try {
    const paths = process.argv.slice(2);
    if (!paths.length || paths.length > 100) {
      throw new Error('Usage: node review-report/coverage-cli.js FILE [FILE ...]');
    }
    process.stdout.write(format(coverage(paths.map(readRun))) + '\n');
  } catch (error) {
    process.stderr.write(error.message + '\n');
    process.exitCode = 1;
  }
}

module.exports = { readRun, format };
