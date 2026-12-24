const fs = require('node:fs');
const { analyzeRuns } = require('./bundle');

function readRun(path) {
  const stat = fs.statSync(path);
  if (!stat.isFile() || stat.size > 2 * 1024 * 1024) {
    throw new Error('Expected a review JSON file of at most 2 MB');
  }
  return JSON.parse(fs.readFileSync(path, 'utf8'));
}

function format(result) {
  return JSON.stringify(result, null, 2);
}

if (require.main === module) {
  try {
    const paths = process.argv.slice(2);
    if (paths.length > 100) {
      throw new Error('Expected no more than 100 review files');
    }
    const runs = paths.map(readRun);
    process.stdout.write(format(analyzeRuns(runs)) + '\n');
  } catch (error) {
    process.stderr.write(error.message + '\n');
    process.exitCode = 1;
  }
}

module.exports = { readRun, format };
