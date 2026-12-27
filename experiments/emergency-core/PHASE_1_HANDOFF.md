# Phase 1 synthetic handoff

## Scope

This is a source-level handoff, not a verification report. The Emergency Core
uses synthetic events only. It is not a crash detector, a dispatch service or
a clinical system. The healthcare preview remains a separate experiment.

## Implementation inventory

- Kafka topic initialization, deterministic worker and synthetic demo.
- In-memory worker ledger with bounded capacity and conflict rejection.
- PostgreSQL incident-history adapter and optional candidate consumer.
- Separate review queue, optional review consumer, reader and manual CLI.
- Read-only local review export viewer with bounded input and text rendering.
- Read-only synthetic review reporting utilities under `review-report/` (summary, comparison, sequence, coverage, evidence, rollup and combined bundle), with synthetic fixtures and unit tests.
- Synthetic regression cases for the review workflow and database boundaries.

See [README](README.md) and [storage guide](storage/README.md) for the
individual components and their limitations.

## CI evidence and deferred research verification

The Emergency Core source milestone was merged in PR #73. Follow-up PR #77
added the synthetic lifecycle reliability acceptance plan, and PR #78 added
the bounded read-only review viewer. The latest CI on PR #78 passed the
backend simulation, synthetic Emergency Core, healthcare directory,
PostgreSQL integration, and Kafka/PostgreSQL redelivery workflows. The
redelivery workflow exercised the isolated review consumer and its restart
path against disposable Kafka-compatible broker and PostgreSQL services.

These are automated synthetic checks, not faculty validation or evidence of
real-world readiness. University-supervised research verification remains
deferred. The following are review tasks, not completed research results:

- Independently inject broker and database outages at defined boundaries.
- Review full producer-to-worker-to-consumer behavior and document its limits.
- Repeat fixture sets in a faculty-supervised environment and record
  environment, commands, results and unresolved failures.
- Review retention, backup, operator identity and authorization requirements.

Use disposable services and synthetic fixtures only when review resumes.
Do not treat source inspection or written tests as passing results.

## Boundaries

The consumers are separate optional paths. A review decision does not
replay an event, authorize dispatch or establish operator identity. The
worker ledger is not durable across restarts. No live integration is enabled.

Production identity, retention, recovery, clinical approval and operational
readiness are outside this milestone. Do not connect real patient data or
emergency services.

## Review record

Use [the faculty review record](PHASE_1_REVIEW_RECORD.md) to capture the
approved scope, evidence, blockers and decision when verification resumes.

## Merge boundary

Phase 1 source milestone was merged in [PR #73](https://github.com/susantagautam55-cyber/Rakshak.AI/pull/73). Synthetic CI passed separately from research runtime validation. A merge does not establish that the worker, storage or healthcare preview is ready for live use. Keep the review record marked not run until evidence is available.

The healthcare preview and Emergency Core remain separate. The healthcare workload selector is a helper, not a live staffing or dispatch mechanism. The existing two-person preview uses fixed roles.

## Phase 1 exit checklist

- Source milestone: synthetic Emergency Core and separate care preview are implemented.
- Runtime research verification: deferred to faculty review; see the review record.
- Live deployment: not approved. No real patient data, notifications or dispatch.
- Merge gate: review the complete PR, confirm the agreed verification scope and obtain passing evidence for any checks required by that scope. Record any deferred checks explicitly before merging.
- Do not expand the milestone with additional healthcare features while closing this phase.

The .NET local-SDK exception applies to the separately agreed .NET work only:
use the pull request CI job as its verification gate, and merge only after it
passes. It does not turn unexecuted synthetic research tests into passing tests.

## Next milestone planning

Before opening another implementation phase, agree its scope against the
[roadmap](../../ROADMAP.md). Keep the following separate:

- Completed: synthetic implementation and passing automated CI on PR #73,
  plus later synthetic reliability and viewer checks.
- Deferred: faculty-supervised research verification recorded in the review record.
- Not authorized: real patient data, live notifications, dispatch or deployment.

A proposed milestone should state its purpose, excluded work, synthetic-only
acceptance tests, dependencies, and review gate. Do not mark a research task
complete merely because an automated workflow passed. Preserve the existing
Kafka architecture and separate care preview while planning the next batch.

## Synthetic lifecycle reliability milestone

Purpose: make the existing synthetic lifecycle easier to reproduce and evaluate,
without changing the Kafka architecture or enabling live integrations.

### Acceptance plan

- Record the exact commit, environment, fixture set and commands for each run.
- Exercise worker and consumer restart with repeated synthetic events; record
  resulting incident history and any duplicate effects.
- Interrupt publication at defined boundaries and document what is published
  before and after restart, including offset acknowledgement behavior.
- Exercise concurrent incident writes and competing review decisions; record
  observed outcomes and compare them with the existing lifecycle contract.
- Repeat the same fixture set and compare results; report nondeterminism,
  failures and unresolved cases rather than treating them as passes.

### Boundaries and review

Use disposable services and synthetic fixtures only. Do not introduce real
participant data, live notifications, dispatch, or healthcare integration.
Keep faculty-supervised runtime verification deferred until adviser engagement.
Automated CI is evidence only for the checks it actually executes. Record
research review results separately in [the review record](PHASE_1_REVIEW_RECORD.md).

### Current automated evidence

The current suite covers deterministic replay, duplicate and conflicting event
IDs, competing review outcomes, invalid candidate rejection, offset validation,
transaction rollback, and bounded review metadata/payloads. The review-consumer
integration workflow tests storage, offset acknowledgement, consumer restart,
and decided-item redelivery against disposable services. These checks do not
cover every broker/database outage or independently controlled failure point.
Treat each CI workflow as evidence only for the commands and services it runs.

## Synthetic review reporting follow-up

The isolated `review-report/` utilities summarize manually prepared version 1
synthetic review records. They are local, read-only and leave the official
review record and source evidence separate. They do not verify observations,
establish reviewer approval or change the deferred status of the research
verification above. See [review-report/README.md](review-report/README.md)
for commands and limitations. Unit tests for these utilities run with the
existing emergency-core test suite and synthetic CI workflows; they are not
faculty-supervised verification.

## Consumer reliability follow-up

The subsequent synthetic storage work adds bounded message validation to the
candidate, review and durable raw consumers, and shared idempotent shutdown.
The raw consumer commits its input offset only after the ledger and outbox
transaction succeeds. The outbox can publish duplicates after a crash; see
[delivery semantics](storage/README.md#synthetic-outbox-delivery-semantics).

[Consumer recovery boundaries](storage/CONSUMER-RECOVERY.md) describe the
current stop-on-error behavior and proposed operator recovery. Bounded retries,
durable quarantine, authorization and automatic replay are not implemented.

The passing disposable CI workflows for these changes are not a substitute
for the deferred independent failure injection and faculty review above.
The review record must remain unverified until that work is actually run.
