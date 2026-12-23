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
- Synthetic regression cases for the review workflow.

See [README](README.md) and [storage guide](storage/README.md) for the
individual components and their limitations.

## Verification deferred

Runtime verification is paused until university review. The following are
review tasks, not completed results:

- Verify the full synthetic producer-to-worker-to-consumer flow.
- Check duplicate delivery after a worker or consumer restart.
- Check partial publication and offset acknowledgement boundaries.
- Check concurrent database writes and competing review decisions.
- Record the environment, commands, results and unresolved failures.

Use disposable services and synthetic fixtures only when review resumes.
Do not treat source inspection or written tests as passing results.

## Boundaries

The two consumers are separate optional paths. A review decision does not
replay an event, authorize dispatch or establish operator identity. The
worker ledger is not durable across restarts. No live integration is enabled.

Production identity, retention, recovery, clinical approval and operational
readiness are outside this milestone. Do not connect real patient data or
emergency services.

## Review record

Use [the faculty review record](PHASE_1_REVIEW_RECORD.md) to capture the
approved scope, evidence, blockers and decision when verification resumes.

## Merge boundary

Phase 1 may be reviewed as a synthetic source milestone separately from runtime validation. A merge does not establish that the worker, storage or healthcare preview is ready for live use. Keep the review record marked not run until evidence is available.

The healthcare preview and Emergency Core remain separate. The healthcare workload selector is a helper, not a live staffing or dispatch mechanism. The existing two-person preview uses fixed roles.
