const test = require('node:test');
const assert = require('node:assert/strict');
const { analyzeRuns } = require('./bundle');

function run(id, items) {
  return { version: 1, synthetic: true, id, items };
}

test('combines status totals, evidence findings, coverage and ordered transitions', () => {
  const result = analyzeRuns([
    run('first', [
      { id: 'a', status: 'passed', observed: 'synthetic observation' },
      { id: 'b', status: 'blocked' }
    ]),
    run('second', [
      { id: 'a', status: 'failed' },
      { id: 'c', status: 'not run' }
    ])
  ]);

  assert.equal(result.synthetic, true);
  assert.equal(result.runCount, 2);
  assert.equal(result.itemObservationCount, 4);
  assert.deepEqual(result.statusCounts, {
    'not run': 1,
    passed: 1,
    failed: 1,
    blocked: 1
  });
  assert.equal(result.evidenceIssueCount, 2);
  assert.equal(result.runs[0].evidenceIssueCount, 1);
  assert.equal(result.runs[1].evidenceIssueCount, 1);
  assert.equal(result.coverage.items.find(item => item.id === 'b')
    .observations[1].status, null);
  assert.equal(result.sequence.counts.regression, 1);
});

test('retains supplied run order and supports an empty input list', () => {
  const result = analyzeRuns([
    run('z-run', [{ id: 'item', status: 'not run' }]),
    run('a-run', [{ id: 'item', status: 'passed', observed: 'recorded' }])
  ]);
  assert.deepEqual(result.sequence.runOrder, ['z-run', 'a-run']);
  assert.deepEqual(analyzeRuns([]).statusCounts, {
    'not run': 0,
    passed: 0,
    failed: 0,
    blocked: 0
  });
});

test('rejects duplicate identifiers, invalid records and more than 100 runs', () => {
  assert.throws(() => analyzeRuns([run('same', []), run('same', [])]), /Duplicate run/);
  assert.throws(() => analyzeRuns([{}]), /version 1 synthetic/);
  assert.throws(() => analyzeRuns(Array.from(
    { length: 101 }, (_, index) => run(String(index), [])
  )), /up to 100/);
});

test('does not mutate supplied records', () => {
  const input = [run('before', [{ id: 'item', status: 'passed' }])];
  const before = JSON.stringify(input);
  analyzeRuns(input);
  assert.equal(JSON.stringify(input), before);
});
