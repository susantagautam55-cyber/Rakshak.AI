# Next milestone proposal: synthetic review reporting

Status: proposed, not approved. This is a source-only planning document.
Phase 1 research verification remains deferred to faculty review.

## Purpose

Make results from an approved synthetic review easier to compare across runs.
The proposed work is a local, read-only reporting utility for existing synthetic
review evidence. It should not change the incident lifecycle or consume live
events. Confirm this scope with the project owner before implementation.

## Proposed deliverables

- Define a versioned input format for manually recorded review results.
- Produce a deterministic summary of run identifiers, outcomes and blockers.
- Compare two records by review item, showing missing items and changed outcomes.
- Provide a plain-text report that can be reviewed without starting services.
- Add synthetic fixtures and automated tests for the reporting behavior.
- Document usage, limitations and how the report relates to the review record.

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
- Tests use only synthetic fixtures and run in the existing CI environment.
- Documentation distinguishes automated checks from independent review.

## Dependencies and review gate

Review the existing review record, evidence map and export viewer before
choosing a format. Reuse existing conventions where practical rather than
creating a second source of truth. Confirm the proposed scope and acceptance
criteria before opening implementation work. Require passing CI on the exact
pull request head before merging; record any deferred checks explicitly.

## Excluded work

No real patient or participant data, external notifications, dispatch,
healthcare integration, production deployment or new data collection.
No changes to Kafka topology, incident decisions or review authorization.
No claim of independent validation or research readiness. Faculty-supervised
verification remains a separate activity.

## Open decisions

- Whether the existing viewer can provide the report without a new utility.
- Whether comparison should be a separate command or an option of the viewer.
- Which existing synthetic export format is the canonical input.
- Whether the project owner wants this milestone before other roadmap work.

See [the handoff](PHASE_1_HANDOFF.md) and
[review record](PHASE_1_REVIEW_RECORD.md) for current boundaries.
