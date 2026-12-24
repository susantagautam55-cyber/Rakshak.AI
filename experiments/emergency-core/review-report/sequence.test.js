const test = require('node:test');
const assert = require('node:assert/strict');
const { sequence } = require('./sequence');

function run(id, items) {
  return { version: 1, synthetic: true, id, items };
}

test('reports adjacent regressions, recoveries and other changes', () => {
  const result = sequence([
    run('first', [
      { id: 'a', status: 'passed' },
      { id: 'b', status: 'failed' },
      { id: 'c', status: 'not run' },
      { id: 'd', status: 'blocked' }
    ]),
    run('second', [
      { id: 'a', status: 'failed' },
      { id: 'b', status: 'passed' },
      { id: 'c', status: 'passed' },
      { id: 'd', status: 'not run' }
    ])
  ]);
  assert.deepEqual(result.counts, { regression: 1, recovery: 2, other: 1 });
  assert.equal(result.transitions.length, 4);
  assert.equal(result.transitions.find(item => item.id === 'a').category, 'regression');
  assert.equal(result.transitions.find(item => item.id === 'd').category, 'other');
});

test('does not infer transitions when an item is absent from either adjacent run', () => {
  const result = sequence([
    run('first', [{ id: 'a', status: 'passed' }]),
    run('second', []),
    run('third', [{ id: 'a', status: 'failed' }])
  ]);
  assert.equal(result.transitionCount, 0);
  assert.equal(result.pairCount, 2);
});

test('preserves caller order and sorts transitions within each pair', () => {
  const result = sequence([
    run('later-label', [
      { id: 'z', status: 'passed' },
      { id: 'a', status: 'passed' }
    ]),
    run('earlier-label', [
      { id: 'z', status: 'blocked' },
      { id: 'a', status: 'failed' }
    ])
  ]);
  assert.deepEqual(result.runOrder, ['later-label', 'earlier-label']);
  assert.deepEqual(result.transitions.map(item => item.id), ['a', 'z']);
});

test('rejects invalid input, duplicate run identifiers and more than 100 runs', () => {
  assert.throws(() => sequence({}), /ordered synthetic runs/);
  assert.throws(() => sequence([run('same', []), run('same', [])]), /Duplicate run/);
  assert.throws(() => sequence(Array.from({ length: 101 }, (_, index) => run(String(index), []))), /up to 100/);
});

test('does not mutate input records', () => {
  const input = [run('a', [{ id: 'item', status: 'passed' }]), run('b', [{ id: 'item', status: 'failed' }])];
  const before = JSON.stringify(input);
  sequence(input);
  assert.equal(JSON.stringify(input), before);
});
