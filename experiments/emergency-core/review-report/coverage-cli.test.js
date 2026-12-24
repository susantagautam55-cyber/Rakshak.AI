const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { format } = require('./coverage-cli');
const { coverage } = require('./coverage');

test('formatter labels absent observations as missing', () => {
  const result = coverage([
    { version: 1, synthetic: true, id: 'a', items: [{ id: 'item', status: 'passed' }] },
    { version: 1, synthetic: true, id: 'b', items: [] }
  ]);
  assert.match(format(result), /item: a=passed, b=missing/);
  assert.match(format(result), /not review approval/);
});

test('CLI prints deterministic coverage from fixture files', () => {
  const cli = path.join(__dirname, 'coverage-cli.js');
  const before = path.join(__dirname, 'fixtures', 'before.json');
  const after = path.join(__dirname, 'fixtures', 'after.json');
  const result = spawnSync(process.execPath, [cli, before, after], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Synthetic review coverage/);
  assert.match(result.stdout, /missing/);
  assert.match(result.stdout, /not review approval/);
});

test('CLI rejects empty arguments', () => {
  const cli = path.join(__dirname, 'coverage-cli.js');
  const result = spawnSync(process.execPath, [cli], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Usage:/);
});
