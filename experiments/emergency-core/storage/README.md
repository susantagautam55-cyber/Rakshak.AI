# Synthetic incident storage

The PostgreSQL schema and transaction adapter are an isolated simulation experiment. They are not automatically applied or connected to the Kafka worker. Use synthetic data only; no patient information or live dispatch.

## Files

- `001_incident_history.sql`: creates incident snapshots and transition history in a disposable PostgreSQL database.
- `postgres.js`: accepts a pg-compatible pool, serializes writers per incident and uses the existing lifecycle reducer to validate and replay history.
- `postgres.test.js`: transaction-stub tests for replay, duplicates, conflicts and rollback.
- `postgres.integration.test.js`: optional real PostgreSQL test, enabled with `TEST_DATABASE_URL`.

The snapshot and history are written in one transaction. An identical repeated event returns the reconstructed current state; conflicting content for the same event ID is rejected. A confirmed state does not authorize external actions.

## Testing

GitHub Actions runs the storage tests with a disposable PostgreSQL 16 service. The integration test applies the schema to the supplied database; never point it at an existing or production database. Without `TEST_DATABASE_URL`, the real database test is skipped.

## Remaining work

- Integrate the adapter with the Kafka worker in a separate, tested change.
- Commit the database transaction before acknowledging the Kafka input; handle redelivery after a crash.
- Expand restart, rollback and concurrency coverage against PostgreSQL.
- Define retention, backup and recovery before any use beyond synthetic simulation.

Passing synthetic tests does not establish real-world safety or readiness.

## Optional candidate consumer

The separate `consumer.js` reads the synthetic `incidents` topic and stores only incident candidates as detected. It commits the Kafka offset after the database transaction succeeds. A crash before offset commit can cause redelivery; the database recognizes identical events. This does not make the upstream producer or other topics exactly-once.

For a disposable local environment only, install the optional driver with `npm install --no-save pg@8` in the emergency-core directory. Apply `001_incident_history.sql` to a new disposable PostgreSQL database, set `SYNTHETIC_DATABASE_URL` to its connection URL, and run `node storage/consumer.js`. Kafka must already be running and topics initialized. Run the existing worker and demo separately. Never use a production database or real data.

The candidate mapping and failure-before-acknowledgement boundary have unit tests. Full Kafka-to-PostgreSQL end-to-end, restart and broker-failure tests are still required. No external actions are performed.
