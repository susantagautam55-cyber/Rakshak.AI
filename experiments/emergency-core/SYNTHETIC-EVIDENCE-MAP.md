# Synthetic lifecycle evidence map

This is a proposed review checklist, not a test report. Independent research
verification is deferred until faculty engagement. See the
[review record](PHASE_1_REVIEW_RECORD.md) for recording actual results.

| Review area | Expected evidence | Independent status |
| --- | --- | --- |
| End-to-end lifecycle | Fixture input and resulting incident history | Not run |
| Worker restart | Before and after ledger and output observations | Not run |
| Consumer redelivery | Stored record and source offset before and after restart | Not run |
| Partial publication | Published events and pending outbox entries at interruption | Not run |
| Storage acknowledgement | Transaction outcome and offset position | Not run |
| Concurrent writes | Submitted events and resulting history | Not run |
| Competing review decisions | Both attempts and the persisted outcome | Not run |

## Recording a run

Use the exact commit and fixture version. Record service versions, commands,
expected and observed outcomes, and evidence locations. Keep each repetition
separate. Record failures and blocked checks without converting them to passes.

## Existing automated checks

The [handoff](PHASE_1_HANDOFF.md) describes the scope of synthetic CI.
Inspect the actual workflow and run before attributing coverage to a check.
A passing workflow is not independent research verification.

## Boundaries

Use disposable services and synthetic fixtures only after scope approval.
No real patient data, live notifications, dispatch or healthcare integration.
See the [proposed review plan](SYNTHETIC-RELIABILITY-PLAN.md).
