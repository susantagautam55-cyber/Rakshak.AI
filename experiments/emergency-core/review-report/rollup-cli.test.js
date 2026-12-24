const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { format } = require('./rollup-cli');
const { rollup } = require('./rollup');
const before = path.join(__dirname, 'fixtures/before.json');
const after = path.join(__dirname, 'fixtures/after.json');
const cli = path.join(__dirname, 'rollup-cli.js');

test('rollup CLI reads multiple fixtures without changing them', () => {
  const original = [before, after].map(p => fs.readFileSync(p, 'utf8'));
  const result = spawnSync(process.execPath, [cli, before, after], { encoding: 'utf8' });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /Runs: 2/);
  assert.match(result.stdout, /not review approval/);
  assert.deepEqual([before, after].map(p => fs.readFileSync(p, 'utf8')), original);
});

test('rollup CLI rejects missing and duplicate inputs', () => {
  for (const args of [[], [before, before], [path.join(__dirname, 'missing.json')]]) {
    const result = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.ok(result.stderr.trim());
  }
});

test('empty rollup is not presented as approval', () => {
  const output = format(rollup([]));
  assert.match(output, /Runs: 0/);
  assert.match(output, /passed: 0/);
  assert.match(output, /not review approval/);
});
