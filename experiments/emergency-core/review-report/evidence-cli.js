const fs = require('node:fs');
const { lintRun } = require('./evidence');

function readRun(path) {
  const stat = fs.statSync(path);
  if (!stat.isFile() || stat.size > 2 * 1024 * 1024) {
    throw new Error('Expected a review JSON file of at most 2 MB');
  }
  return JSON.parse(fs.readFileSync(path, 'utf8'));
}

function format(result) {
  const lines = [
    'Synthetic review evidence check',
    'Run: ' + result.runId,
    'Items: ' + result.itemCount,
    'Findings: ' + result.issueCount
  ];
  for (const issue of result.issues) {
    lines.push(issue.id + ' [' + issue.status + '] ' + issue.rule + ': ' + issue.message);
  }
  lines.push('No findings means only that these evidence-presence checks found no gaps.');
  lines.push('Synthetic observations only; not review approval.');
  return lines.join('\n');
}

if (require.main === module) {
  try {
    const paths = process.argv.slice(2);
    if (paths.length !== 1) {
      throw new Error('Usage: node review-report/evidence-cli.js FILE');
    }
    process.stdout.write(format(lintRun(readRun(paths[0]))) + '\n');
  } catch (error) {
    process.stderr.write(error.message + '\n');
    process.exitCode = 1;
  }
}

module.exports = { readRun, format };
