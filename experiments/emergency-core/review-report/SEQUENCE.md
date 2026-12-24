# Synthetic review sequence report

The sequence report compares the status of the same item across adjacent
review runs. File order supplied to the command is treated as the intended
sequence; run identifiers are labels and are not sorted to guess chronology.

Run it from the emergency-core directory:

```sh
node review-report/sequence-cli.js review-report/fixtures/before.json review-report/fixtures/after.json
node --test review-report/sequence.test.js
node --test review-report/sequence-cli.test.js
```

The command accepts 2 to 100 JSON files, each limited to 2 MB. Every record
must use the version 1 synthetic review format. Input files are read-only.

A transition from `passed` to `failed` or `blocked` is labelled a
regression. A transition from `failed`, `blocked` or `not run` to
`passed` is labelled a recovery. Other status changes are reported
separately. Unchanged statuses are omitted.

An item must exist in both runs of an adjacent pair to produce a transition.
If an item is absent from either run, no status is inferred for that pair.
This avoids treating missing observations as unchanged, passed or failed.

The output is descriptive, not a quality score or approval. It does not
verify the truth of observations, establish chronology beyond supplied file
order, or authorize deployment, notification or dispatch. Use fictional
synthetic records only; do not include patient information or live endpoints.
Independent review remains deferred.
