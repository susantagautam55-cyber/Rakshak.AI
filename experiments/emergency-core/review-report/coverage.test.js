const test = require('node:test');
const assert = require('node:assert/strict');
const { coverage } = require('./coverage');

const run = (id, items) => ({ version: 1, synthetic: true, id, items });

test('coverage aligns observations and distinguishes missing from not run', () => {
  const a = run('a', [{ id: 'x', status: 'not run' }, { id: 'y', status: 'passed' }]);
  const b = run('b', [{ id: 'x', status: 'blocked' }]);
  const result = coverage([b, a]);
  assert.deepEqual(result, {
    synthetic: true,
    runs: ['a', 'b'],
    items: [
      { id: 'x', observations: [{ run: 'a', status: 'not run' }, { run: 'b', status: 'blocked' }] },
      { id: 'y', observations: [{ run: 'a', status: 'passed' }, { run: 'b', status: null }] }
    ]
  });
  assert.deepEqual(coverage([a, b]), result);
});

test('empty input and empty runs are supported', () => {
  assert.deepEqual(coverage([]), { synthetic: true, runs: [], items: [] });
  assert.deepEqual(coverage([run('a', [])]), { synthetic: true, runs: ['a'], items: [] });
});

test('invalid and duplicate runs are rejected', () => {
  assert.throws(() => coverage(null));
  assert.throws(() => coverage(Array(101).fill(run('a', []))));
  assert.throws(() => coverage([run('a', []), run('a', [])]));
  assert.throws(() => coverage([run('a', [{ id: 'x', status: 'unknown' }])]));
  assert.throws(() => coverage([{ ...run('a', []), synthetic: false }]));
});

test('coverage does not mutate inputs', () => {
  const input = [run('b', [{ id: 'x', status: 'passed' }]), run('a', [])];
  const before = JSON.stringify(input);
  coverage(input);
  assert.equal(JSON.stringify(input), before);
});
