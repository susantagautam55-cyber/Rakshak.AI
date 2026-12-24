const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { format } = require('./sequence-cli');
const { sequence } = require('./sequence');

test('formatter labels transition categories and limitations', () => {
  const result = sequence([
    { version: 1, synthetic: true, id: 'before', items: [{ id: 'item', status: 'passed' }] },
    { version: 1, synthetic: true, id: 'after', items: [{ id: 'item', status: 'failed' }] }
  ]);
  const output = format(result);
  assert.match(output, /before -> after: item passed -> failed \(regression\)/);
  assert.match(output, /Missing items are not treated as unchanged or passed/);
  assert.match(output, /not review approval/);
});

test('CLI reads fixture files in the supplied order', () => {
  const cli = path.join(__dirname, 'sequence-cli.js');
  const before = path.join(__dirname, 'fixtures', 'before.json');
  const after = path.join(__dirname, 'fixtures', 'after.json');
  const result = spawnSync(process.execPath, [cli, before, after], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Synthetic review sequence/);
  assert.match(result.stdout, /Run order:/);
});

test('CLI rejects fewer than two files', () => {
  const cli = path.join(__dirname, 'sequence-cli.js');
  const result = spawnSync(process.execPath, [cli], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Usage:/);
});
