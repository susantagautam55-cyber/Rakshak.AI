# Milestone record: synthetic review reporting

Status: source utilities implemented and covered by synthetic checks.
Faculty-supervised research verification remains deferred to the university
review. This is a source-level record, not a verification report.

## Purpose

Make results from an approved synthetic review easier to compare across runs.
The delivered work is a local, read-only reporting utility for existing
synthetic review evidence. It does not change the incident lifecycle or
consume live events.

## Delivered utilities

- Version 1 input format for manually prepared synthetic review records,
  documented with fixtures and usage in `review-report/README.md`.
- Summary and comparison reports for run identifiers, outcomes, blockers and
  changed items.
- Sequence, coverage, evidence and rollup reports, plus a combined bundle
  report.
- Plain-text or JSON output that can be reviewed without starting services.
- Synthetic fixtures and automated checks for the reporting behavior.
- Documentation of usage, limitations and the relationship to the review
  record and export viewer.

## Input and output rules

Use synthetic identifiers and explicitly marked synthetic records only. Reject
unknown versions, duplicate run identifiers within a report and invalid status
values. Keep expected and observed outcomes separate. Do not convert a missing
result into a pass. Preserve the source record identifiers in the report.
Use a stable ordering so the same inputs produce the same output. Do not
overwrite input files. Report malformed inputs as errors, not empty success.

## Acceptance criteria

- Identical inputs produce identical report text.
- A missing result remains missing or not run, never passed.
- Failed and blocked results remain visible in the summary.
- Comparing two runs identifies added, removed and changed review items.
- Invalid input returns a clear failure without modifying the input.
- Automated checks use only synthetic fixtures and run in the existing CI
  environment.
- Documentation distinguishes automated checks from independent review.

## Dependencies and review gate

The utilities reuse the existing version 1 synthetic review-record
conventions and fixtures rather than creating a second review data source.
The local viewer export format remains separate. Automated checks cover the
reporting utilities on synthetic inputs; they do not constitute
faculty-supervised verification. Changes to this milestone follow the
[roadmap](../../ROADMAP.md) and the
[review record](PHASE_1_REVIEW_RECORD.md).

## Excluded work

No real patient or participant data, external notifications, dispatch,
healthcare integration, production deployment or new data collection.
No changes to Kafka topology, incident decisions or review authorization.
No claim of independent validation or research readiness. Faculty-supervised
verification remains a separate activity.

## Resolved implementation choices

- Comparison is provided through separate report commands rather than
  changing the local viewer.
- The version 1 synthetic review record is the input format; the local viewer
  export format is not read by these utilities.
- Reporting remains a read-only local utility rather than part of the Kafka or
  PostgreSQL runtime.
- Whether these utilities are used during an approved review session remains
  a matter for faculty-supervised verification.

See [the handoff](PHASE_1_HANDOFF.md) and
[review record](PHASE_1_REVIEW_RECORD.md) for current boundaries.
