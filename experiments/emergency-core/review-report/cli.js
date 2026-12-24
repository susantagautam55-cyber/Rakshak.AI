const fs = require('node:fs');
const { summarize, compare } = require('./report');

function readRun(path) {
  const stat = fs.statSync(path);
  if (!stat.isFile() || stat.size > 2 * 1024 * 1024) {
    throw new Error('Expected a review JSON file of at most 2 MB');
  }
  return JSON.parse(fs.readFileSync(path, 'utf8'));
}

try {
  const [command, first, second, ...extra] = process.argv.slice(2);
  if (extra.length || !first ||
      !((command === 'summary' && !second) || (command === 'compare' && second))) {
    throw new Error('Usage: node review-report/cli.js summary FILE | compare BEFORE AFTER');
  }
  const output = command === 'summary'
    ? summarize(readRun(first))
    : compare(readRun(first), readRun(second));
  process.stdout.write(output + '\n');
} catch (error) {
  process.stderr.write(error.message + '\n');
  process.exitCode = 1;
}
