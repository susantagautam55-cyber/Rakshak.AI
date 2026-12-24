# Synthetic evaluation evidence

Use this worksheet for an approved, disposable simulation run. It is not a
research approval or a claim of readiness. The [review record](PHASE_1_REVIEW_RECORD.md)
remains the summary of review decisions.

## Run identity

- Repository commit:
- Date and reviewer:
- Environment and service versions:
- Fixture set and revision:
- Commands and configuration:
- Expected result and source of expectation:
- Evidence location:

## Observations

| Scenario | Expected behavior | Observed behavior | Result | Evidence |
| --- | --- | --- | --- | --- |
| Repeated synthetic event | No additional stored effect for identical input | | Not run | |
| Conflicting event content | Conflict is reported, not accepted as identical | | Not run | |
| Consumer restart | Redelivery does not create an additional stored effect | | Not run | |
| Publication interruption | Record any duplicate publication and source offset state | | Not run | |
| Concurrent review decisions | Record which decision persists and any rejected attempt | | Not run | |

Use passed, failed, blocked or not run. Record the actual result even when it
differs from the expectation. A passing automated check covers only its own
fixture and execution path.

## Comparison

- Previous run and commit, if available:
- Differences in stored history:
- Differences in published messages:
- Differences in offsets:
- Unexplained differences:

## Findings

For each finding, record the scenario, reproduction steps, expected and
observed results, evidence location, and follow-up owner. Keep unresolved
failures visible. Do not record a pass when evidence is missing.

## Limits

Use synthetic fixtures and disposable services only. Do not use real patient
data, live notifications or dispatch. Independent failure injection and
faculty-supervised research verification remain deferred until approved.
