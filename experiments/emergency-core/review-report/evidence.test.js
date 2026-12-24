const test = require('node:test');
const assert = require('node:assert/strict');
const { lintRun } = require('./evidence');

function run(items) {
  return { version: 1, synthetic: true, id: 'evidence-example', items };
}

test('flags passed and failed items without observed results', () => {
  const result = lintRun(run([
    { id: 'pass', status: 'passed' },
    { id: 'fail', status: 'failed', observed: ' ' }
  ]));
  assert.equal(result.issueCount, 2);
  assert.deepEqual(result.issues.map(issue => issue.rule), [
    'observation-required', 'observation-required'
  ]);
});

test('flags blocked items without a blocker explanation', () => {
  const result = lintRun(run([
    { id: 'blocked', status: 'blocked', blocker: '' }
  ]));
  assert.equal(result.issues[0].rule, 'blocker-required');
});

test('accepts descriptive evidence and leaves not-run items untouched', () => {
  const input = run([
    { id: 'passed', status: 'passed', observed: 'Synthetic result recorded' },
    { id: 'failed', status: 'failed', observed: 'Expected retry was absent' },
    { id: 'blocked', status: 'blocked', blocker: 'Broker fixture unavailable' },
    { id: 'not-run', status: 'not run' }
  ]);
  const original = structuredClone(input);
  const result = lintRun(input);
  assert.equal(result.issueCount, 0);
  assert.deepEqual(input, original);
});

test('sorts findings and rejects invalid review records', () => {
  const result = lintRun(run([
    { id: 'z-item', status: 'passed' },
    { id: 'a-item', status: 'failed' }
  ]));
  assert.deepEqual(result.issues.map(issue => issue.id), ['a-item', 'z-item']);
  assert.throws(() => lintRun({ version: 1, synthetic: false, id: 'bad', items: [] }));
});

test('an empty run produces no findings without implying approval', () => {
  const result = lintRun(run([]));
  assert.equal(result.itemCount, 0);
  assert.equal(result.issueCount, 0);
  assert.equal(result.synthetic, true);
});
