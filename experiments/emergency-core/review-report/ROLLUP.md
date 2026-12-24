# Synthetic review rollup

The rollup module aggregates manually prepared version 1 synthetic review runs.
It reuses the existing report validator and accepts up to 100 runs with unique
run identifiers. Each run may contain up to 1,000 items.

```js
const { rollup } = require('./review-report/rollup');
const before = require('./review-report/fixtures/before.json');
const after = require('./review-report/fixtures/after.json');
const summary = rollup([before, after]);
console.log(JSON.stringify(summary, null, 2));
```

Run the tests from the emergency-core directory:

```sh
node --test review-report/rollup.test.js
```

The result contains counts by status, per-run counts, and an attention list
for every item not marked passed. Runs and attention items are sorted by
identifier for repeatable output. An empty run has zero items; an empty
attention list does not mean a review was completed or approved.

The same item identifier may appear in different runs. Counts represent
observations across runs, not unique issues or the latest state. Use the
comparison utility to examine changes between two runs. This module does not
read files, contact services, verify evidence, or authorize deployment.
Use fictional data only. Independent review remains deferred.

## Command line

From the emergency-core directory:

```sh
node review-report/rollup-cli.js review-report/fixtures/before.json review-report/fixtures/after.json
node --test review-report/rollup-cli.test.js
```

The command reads at most 100 files, each at most 2 MB. It prints a
summary and attention list without changing inputs. Invalid inputs return
a nonzero exit code. A successful command means the records were parsed,
not that the review passed.
