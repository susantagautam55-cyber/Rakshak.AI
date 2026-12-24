# Combined synthetic review report

The bundle report combines the existing version 1 review utilities into one
read-only result. It includes per-run status totals, evidence-presence
findings, cross-run coverage, and adjacent-run transitions.

Run from the emergency-core directory:

```sh
node review-report/bundle-cli.js review-report/fixtures/before.json review-report/fixtures/after.json
node --test review-report/bundle.test.js
node --test review-report/bundle-cli.test.js
```

Pass files in the order they should be compared. The report preserves that
order for sequence analysis. Coverage aligns item identifiers across runs;
a null status means an item was absent, not that it passed or was unchanged.
Evidence findings apply the existing descriptive-field checks to each run.

The command accepts up to 100 JSON files, each limited to 2 MB. It does not
modify input files or connect to Kafka, PostgreSQL, external services, or
patient records. An empty input list produces an empty synthetic report.

This is a reporting convenience, not a new source of review truth. It does
not verify observations, establish reviewer approval, measure real-world
reliability, or authorize deployment, notification, or dispatch. Use
fictional synthetic records only. Independent review remains deferred.
