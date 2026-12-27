# Synthetic review reporting

This local, read-only utility summarizes manually prepared synthetic review
records. It does not connect to Kafka, PostgreSQL or external services. It
does not read the existing viewer export format; that format is different.
The examples are fictional, not completed review evidence.

From the emergency-core directory:

```sh
node review-report/cli.js summary review-report/fixtures/before.json
node review-report/cli.js compare review-report/fixtures/before.json review-report/fixtures/after.json
node review-report/sequence-cli.js review-report/fixtures/before.json review-report/fixtures/after.json
node review-report/coverage-cli.js review-report/fixtures/before.json review-report/fixtures/after.json
node review-report/evidence-cli.js review-report/fixtures/before.json
node review-report/rollup-cli.js review-report/fixtures/before.json review-report/fixtures/after.json
node review-report/bundle-cli.js review-report/fixtures/before.json review-report/fixtures/after.json
node --test review-report/*.test.js
```

## Tools and documents

- [Summary and comparison](report.js): per-run counts and item-level differences between two runs.
- [Sequence report](SEQUENCE.md): adjacent-run regressions, recoveries and other status changes.
- [Coverage matrix](COVERAGE.md): item presence and status aligned across runs.
- [Evidence checks](EVIDENCE.md): flags missing `observed` or `blocker` text based on status.
- [Rollup](ROLLUP.md): status totals and attention list across runs.
- [Combined bundle](BUNDLE.md): one report combining totals, evidence findings, coverage and transitions.

A version 1 record has `version: 1`, `synthetic: true`, a unique run `id`,
and an `items` array. Each item has a unique `id` and a status of
`not run`, `passed`, `failed` or `blocked`. Optional text fields are
`expected`, `observed` and `blocker`. See the fixtures for examples.
The CLI accepts files up to 2 MB and up to 1,000 items per run. Invalid
records return a nonzero exit code. Input files are never modified.

Comparison reports added, removed, changed and unchanged items. Missing
items are not treated as passed. The sequence report compares items only
between adjacent files, using the supplied file order. It labels transitions
from passed to failed or blocked as regressions, and transitions from failed,
blocked or not run to passed as recoveries. Missing items do not create
transitions. See [SEQUENCE.md](SEQUENCE.md) for the full rules.

The utility does not verify the truth of a recorded outcome or establish
reviewer approval. Keep the official review record and source evidence
separately.

Use synthetic data only. Do not enter patient information, credentials or
live endpoints. Independent faculty review remains deferred. This tool
does not authorize deployment, notification or dispatch.
