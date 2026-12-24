const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { summarize, compare } = require('./report');
const before = require('./fixtures/before.json');
const after = require('./fixtures/after.json');

test('summary is deterministic and preserves failed and blocked results', () => {
  const report = summarize(before);
  assert.equal(report, summarize({ ...before, items: [...before.items].reverse() }));
  assert.match(report, /failed=1/);
  assert.match(report, /blocked=1/);
  assert.match(report, /not run=1/);
  assert.match(report, /passed=0/);
});

test('comparison shows added, removed, changed and unchanged items', () => {
  const report = compare(before, after);
  assert.match(report, /concurrent writes: added/);
  assert.match(report, /partial publication: removed/);
  assert.match(report, /worker restart: changed/);
  assert.match(report, /consumer restart: unchanged/);
  assert.match(report, /not run.*passed/);
});

test('invalid records never become successful reports', () => {
  for (const run of [
    { ...before, version: 2 },
    { ...before, synthetic: false },
    { ...before, items: [{ id: 'x', status: 'unknown' }] },
    { ...before, items: [{ id: 'x', status: 'passed' }, { id: 'x', status: 'passed' }] },
    { ...before, items: [{ id: 'x', status: 'passed', observed: 4 }] }
  ]) assert.throws(() => summarize(run));
  assert.throws(() => compare(before, before));
});

test('CLI reports errors with a nonzero exit code', () => {
  const cli = path.join(__dirname, 'cli.js');
  const result = spawnSync(process.execPath, [cli, 'summary', path.join(__dirname, 'fixtures/before.json')], { encoding: 'utf8' });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /failed=1/);
  const invalid = spawnSync(process.execPath, [cli, 'summary'], { encoding: 'utf8' });
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /Usage:/);
});

test('comparison preserves changes to evidence even when status stays the same', () => {
  const first = { version: 1, synthetic: true, id: 'first', items: [
    { id: 'restart', status: 'blocked', blocker: 'Broker unavailable' }
  ] };
  const second = { version: 1, synthetic: true, id: 'second', items: [
    { id: 'restart', status: 'blocked', blocker: 'Database unavailable' }
  ] };
  const result = compare(first, second);
  assert.match(result, /restart: changed/);
  assert.match(result, /Broker unavailable/);
  assert.match(result, /Database unavailable/);
});

test('empty runs have zero counts and do not imply a pass', () => {
  const report = summarize({ version: 1, synthetic: true, id: 'empty', items: [] });
  assert.match(report, /passed=0/);
  assert.match(report, /not run=0/);
});

test('CLI compares files without modifying them', () => {
  const fs = require('node:fs');
  const cli = path.join(__dirname, 'cli.js');
  const first = path.join(__dirname, 'fixtures/before.json');
  const second = path.join(__dirname, 'fixtures/after.json');
  const original = [fs.readFileSync(first, 'utf8'), fs.readFileSync(second, 'utf8')];
  const result = spawnSync(process.execPath, [cli, 'compare', first, second], { encoding: 'utf8' });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /worker restart: changed/);
  assert.deepEqual([fs.readFileSync(first, 'utf8'), fs.readFileSync(second, 'utf8')], original);
});
