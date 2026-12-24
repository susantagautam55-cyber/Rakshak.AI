# Synthetic review coverage

The coverage matrix aligns item identifiers across up to 100 version 1
synthetic runs. Each run must have a unique identifier. Validation uses
the same rules as the existing review report.

```js
const { coverage } = require('./review-report/coverage');
const before = require('./review-report/fixtures/before.json');
const after = require('./review-report/fixtures/after.json');
console.log(JSON.stringify(coverage([before, after]), null, 2));
```

Run the tests from the emergency-core directory:

```sh
node --test review-report/coverage.test.js
node --test review-report/coverage-cli.test.js
```

For a readable command-line matrix:

```sh
node review-report/coverage-cli.js review-report/fixtures/before.json review-report/fixtures/after.json
```

Runs and items are sorted by identifier. Each item has one observation
per run. A null status means the item was absent from that run; it is
different from the explicit "not run" status. Empty runs are retained.

The CLI reads at most 100 files, each at most 2 MB, and does not modify
input files. A successful command means the records were parsed, not
that the review passed.

The matrix describes recorded observations only. It does not establish
that an item was verified, that a review is complete, or that a system
is ready for deployment. Use fictional data only.
