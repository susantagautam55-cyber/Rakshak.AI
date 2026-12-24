# Synthetic review evidence checks

The evidence checker adds a small, deterministic completeness check on top of
the version 1 synthetic review format. It does not change the report validator
or rewrite review statuses.

The current rules are:

- An item marked `passed` or `failed` should include a non-empty `observed`
  result.
- An item marked `blocked` should include a non-empty `blocker` explanation.
- An item marked `not run` does not require either field.

Run the checker from the emergency-core directory:

```sh
node review-report/evidence-cli.js review-report/fixtures/before.json
node --test review-report/evidence.test.js
node --test review-report/evidence-cli.test.js
```

The command accepts exactly one JSON file, limited to 2 MB. It reads the file
without changing it. Invalid review records or unreadable files return a
nonzero exit code.

A finding means a required descriptive field is missing. No findings do not
prove that the observation is accurate, that evidence is sufficient, or that
a review is complete. The checker does not inspect logs, databases, Kafka,
external services, patient data, or deployment state. It does not approve
dispatch or deployment.

Use fictional synthetic records only. Independent review remains deferred.
