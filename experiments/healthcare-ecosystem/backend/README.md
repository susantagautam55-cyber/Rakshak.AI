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
