const test = require('node:test');
const assert = require('node:assert/strict');
const { rollup } = require('./rollup');
const run = (id, items) => ({ version: 1, synthetic: true, id, items });

test('rollup counts outcomes and sorts attention without treating missing work as passed', () => {
  const input = [
    run('z', [{ id: 'b', status: 'blocked', blocker: 'fixture missing' }, { id: 'a', status: 'passed' }]),
    run('a', [{ id: 'c', status: 'failed' }, { id: 'd', status: 'not run' }])
  ];
  const original = JSON.stringify(input);
  const result = rollup(input);
  assert.deepEqual(result.counts, { 'not run': 1, passed: 1, failed: 1, blocked: 1 });
  assert.deepEqual(result.runs.map(x => x.id), ['a', 'z']);
  assert.deepEqual(result.attention.map(x => x.run + '/' + x.id), ['a/c', 'a/d', 'z/b']);
  assert.equal(result.attention[2].blocker, 'fixture missing');
  assert.equal(JSON.stringify(input), original);
  assert.deepEqual(rollup(input.slice().reverse()), result);
});

test('empty runs are not evidence of success', () => {
  const result = rollup([run('empty', [])]);
  assert.equal(result.runs[0].count, 0);
  assert.equal(result.counts.passed, 0);
  assert.deepEqual(result.attention, []);
  assert.equal(rollup([]).runCount, 0);
});

test('rejects duplicate runs and invalid synthetic records', () => {
  assert.throws(() => rollup([run('same', []), run('same', [])]));
  assert.throws(() => rollup([{ ...run('a', []), synthetic: false }]));
  assert.throws(() => rollup([run('a', [{ id: 'x', status: 'unknown' }])]));
  assert.throws(() => rollup(Array.from({ length: 101 }, (_, i) => run(String(i), []))));
});
