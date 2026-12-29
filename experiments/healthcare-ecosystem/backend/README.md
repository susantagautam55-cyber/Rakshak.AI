# Healthcare backend foundation

This directory contains the first implementation pieces for the healthcare workflow. It is not a running API or a live healthcare service. Use fictional data only.

## Run the lifecycle tests

From this directory, with Node.js 20 or later installed:

```sh
npm test
```

The lifecycle module proposes state changes in memory. It does not persist them or check actor permissions. Database concurrency and transaction handling must be implemented separately.

## Database files

The SQL files in `migrations` describe the proposed PostgreSQL foundation. Apply them in filename order to an empty, isolated development database after reviewing the schema. There is not yet a migration runner or a rollback procedure. Do not apply these files to a shared or production database.

## Remaining work

- Implement and verify migration execution, fictional fixtures and reset procedures.
- Implement transactional request operations, assignment rules and durable submission retries.
- Implement the API and connect the existing healthcare interface.
- Implement outbox publication to Kafka and a simulated notification consumer.
- Run the acceptance plan against the integrated system and record results.
- Resolve the outstanding partner and infrastructure decisions before any live use.

See the [implementation plan](../IMPLEMENTATION_PLAN.md), [acceptance plan](../ACCEPTANCE_PLAN.md) and [relational model](../RELATIONAL_MODEL.md).

## Current implementation

The request operations accept a PostgreSQL-compatible pool supplied by the caller. Submission writes the request, initial history and outbox event together. Transition updates lock the request row and compare the expected version. The caller must supply a valid actor and apply the agreed workflow rules before invoking these operations. Organisation eligibility, assignment validation and actor permissions are not implemented here. Do not expose these functions as a live service.

The publication adapter accepts a publish callback. A failure can cause previously sent events in the same batch to be sent again after rollback. Consumers must deduplicate using the event identifier. Kafka wiring, consumer persistence and notification delivery are not implemented.

The fictional fixture file assumes an empty database with both migrations applied. It is not a reset script. The transaction tests use a fake pool and do not establish PostgreSQL behaviour.

## Next verification

Run the Node tests, then apply migrations and fixtures to an isolated PostgreSQL instance. Verify duplicate submissions, concurrent transitions and rollback with real database transactions. Record the results before adding the HTTP interface. Review event ordering, correlation identifiers and publication retry behaviour before connecting Kafka.

## Request and publication tests

The request tests use a scripted pool to check submission, repeated submission, conflicting keys, rollback and version conflicts. The publisher tests check the event envelope, empty batches and failure after an earlier event was sent.

These tests do not replace PostgreSQL integration tests. They do not verify database constraints, concurrent workers or actual message delivery. A successful publish callback is not confirmation that a staff member has seen a request.

Run all tests from this directory with `npm test`.
