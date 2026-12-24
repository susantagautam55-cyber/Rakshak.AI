const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

test('CLI emits the combined report for supplied fixture files', () => {
  const cli = path.join(__dirname, 'bundle-cli.js');
  const before = path.join(__dirname, 'fixtures', 'before.json');
  const after = path.join(__dirname, 'fixtures', 'after.json');
  const result = spawnSync(process.execPath, [cli, before, after], { encoding: 'utf8' });

  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.synthetic, true);
  assert.equal(report.runCount, 2);
  assert.ok(report.coverage);
  assert.ok(report.sequence);
});

test('CLI accepts an empty run list and rejects more than 100 files', () => {
  const cli = path.join(__dirname, 'bundle-cli.js');
  const empty = spawnSync(process.execPath, [cli], { encoding: 'utf8' });
  assert.equal(empty.status, 0, empty.stderr);
  assert.equal(JSON.parse(empty.stdout).runCount, 0);

  const tooMany = spawnSync(process.execPath,
    [cli, ...Array.from({ length: 101 }, () => 'unused.json')],
    { encoding: 'utf8' });
  assert.equal(tooMany.status, 1);
  assert.match(tooMany.stderr, /no more than 100/);
});
