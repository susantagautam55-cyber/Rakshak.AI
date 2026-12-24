const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { format } = require('./evidence-cli');
const { lintRun } = require('./evidence');
const before = require('./fixtures/before.json');
const cli = path.join(__dirname, 'evidence-cli.js');
const fixture = path.join(__dirname, 'fixtures/before.json');

test('evidence CLI reports missing observations and blockers', () => {
  const original = fs.readFileSync(fixture, 'utf8');
  const result = spawnSync(process.execPath, [cli, fixture], { encoding: 'utf8' });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /Findings: 2/);
  assert.match(result.stdout, /observation-required/);
  assert.match(result.stdout, /blocker-required/);
  assert.equal(fs.readFileSync(fixture, 'utf8'), original);
});

test('evidence CLI rejects missing and extra arguments', () => {
  for (const args of [[], [fixture, fixture]]) {
    const result = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Usage:/);
  }
});

test('formatter makes the limits of an empty check clear', () => {
  const output = format(lintRun({ ...before, items: [] }));
  assert.match(output, /Findings: 0/);
  assert.match(output, /not review approval/);
});
