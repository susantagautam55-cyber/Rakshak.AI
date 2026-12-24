# Synthetic incident storage

The PostgreSQL schema and transaction adapter are an isolated simulation experiment. The schema is not automatically applied. Optional synthetic consumers are provided separately from the Kafka worker. Use synthetic data only; no patient information or live dispatch.

## Files

- `001_incident_history.sql`: creates incident snapshots and transition history in a disposable PostgreSQL database.
- `postgres.js`: accepts a pg-compatible pool, serializes writers per incident and uses the existing lifecycle reducer to validate and replay history.
- `postgres.test.js`: transaction-stub tests for replay, duplicates, conflicts and rollback.
- `postgres.integration.test.js`: optional real PostgreSQL test, enabled with `TEST_DATABASE_URL`.

The snapshot and history are written in one transaction. An identical repeated event returns the reconstructed current state; conflicting content for the same event ID is rejected. A confirmed state does not authorize external actions.

## Testing

GitHub Actions runs the storage tests with a disposable PostgreSQL 16 service. The integration test applies the schema to the supplied database; never point it at an existing or production database. Without `TEST_DATABASE_URL`, the real database test is skipped.

## Remaining work

- Faculty-supervised review of the complete synthetic producer/worker/consumer lifecycle remains deferred.
- Review recovery behavior under independently controlled broker and database outages.
- Define retention, backup and recovery before any use beyond synthetic simulation.

Passing synthetic tests does not establish real-world safety or readiness.

## Optional candidate consumer

The separate `consumer.js` reads the synthetic `incidents` topic and stores only incident candidates as detected. It commits the Kafka offset after the database transaction succeeds. A crash before offset commit can cause redelivery; the database recognizes identical events. This does not make the upstream producer or other topics exactly-once.

For a disposable local environment only, install the optional driver with `npm install --no-save pg@8` in the emergency-core directory. Apply `001_incident_history.sql` to a new disposable PostgreSQL database, set `SYNTHETIC_DATABASE_URL` to its connection URL, and run `node storage/consumer.js`. Kafka must already be running and topics initialized. Run the existing worker and demo separately. Never use a production database or real data.

The candidate mapping and failure-before-acknowledgement boundary have unit tests. The consumer requires Kafka Buffer values, rejects payloads over 256 KiB and invalid UTF-8, and validates partition and offset bounds before decoding or storage access. The optional broker/database integration test simulates a lost acknowledgement after a database commit and checks redelivery after consumer restart. Run it only with disposable services; see `.github/workflows/synthetic-kafka-postgres.yml`. No external actions are performed.

The durable raw consumer applies the same Kafka boundary checks: Buffer-only values, a 256 KiB payload limit, strict UTF-8 decoding, and validated partition/offset values before JSON parsing or database access. It requires an offset acknowledgement handler and commits the Kafka offset only after the event ledger and outbox transaction succeeds. Unit tests cover malformed metadata, invalid payloads and database failure without acknowledgement. The broker integration test remains responsible for end-to-end persistence and redelivery.

All three optional Kafka consumer processes now share an idempotent shutdown helper. Concurrent signal/error cleanup requests wait for the same cleanup operation, and closing the database pool is attempted even if broker disconnect fails. Startup checks prevent the process from subscribing or starting its message loop after a shutdown signal has been received. Unit tests cover concurrent calls and cleanup failures.


## Synthetic review queue

Apply `002_review_queue.sql` and `003_review_queue_limits.sql` to a disposable database to use the isolated `review-queue.js` adapter. The second migration adds limits to an existing review schema; it fails rather than silently accepting existing rows that violate the new constraints. It stores original text and source position, deduplicates identical deliveries and rejects conflicting source contents. A single manual decision is recorded transactionally with the item status.

The caller must supply a reviewer identity; this adapter does not authenticate or authorize reviewers. The optional review consumer is a separate process, not part of the main worker. Approval does not replay events or authorize dispatch. Retention, operator access, replay and recovery procedures remain open design decisions. Use synthetic data only.

The review queue integration test runs in the synthetic PostgreSQL workflow with a disposable database. It covers duplicate delivery, conflicting payloads, schema-level bounds and concurrent decisions. The adapter rejects malformed source metadata, payloads over 256 KiB, offsets outside PostgreSQL BIGINT range, and unbounded reviewer/reason fields before opening a transaction.

## Reading the review queue

`review-reader.js` lists items by status and retrieves an item with its original payload and decision details. The list does not include payloads. The default list contains up to 50 pending items. Review IDs are validated against PostgreSQL BIGINT limits before querying.

This is a database helper, not an operator interface. It does not provide login, permissions or replay. The reader test uses a disposable database.

## Synthetic review commands

The review CLI is a small way to test the queue with synthetic data. It uses the same reader and decision adapter as the database tests. Apply both review schema files first and set `SYNTHETIC_DATABASE_URL` to a disposable database. Install the optional pg driver as described above.

From the emergency-core directory:

```sh
node storage/review-cli.js list pending 50
node storage/review-cli.js get 1
node storage/review-cli.js decide 1 test-operator rejected "Synthetic review"
```

Use an existing item ID instead of 1. List also accepts approved and rejected. A decision can only be recorded once. The reviewer name is supplied by the caller and is not verified. This CLI does not connect to Kafka or dispatch anything. It is not an authenticated operator interface.

## Candidate review adapter

`candidate-review.js` accepts only Kafka Buffer payloads with valid UTF-8, checks the 256 KiB byte limit before decoding or parsing JSON, and validates the partition and offset against PostgreSQL integer limits. It stores the original text in the review queue and acknowledges the source offset only after the database transaction succeeds. A repeated delivery uses the source position to find the existing item. Conflicting payloads are rejected. Malformed, oversized or invalid UTF-8 messages are rejected before database access or acknowledgement.

This adapter is not connected to the main consumer. It does not create an incident, replay a decision or dispatch anything. The caller must provide a disposable database with the review schema and a Kafka offset commit function. The separate candidate consumer also applies the same bounded Buffer, UTF-8 and source-position checks before parsing. Neither consumer is connected to live data.

## Optional review consumer

`review-consumer.js` reads synthetic candidates from the incidents topic and places them in the review queue. It uses a separate consumer group from the existing incident consumer. It does not replace that consumer.

Apply both review schema files to a disposable database first. Install the optional pg and kafkajs drivers, set `SYNTHETIC_DATABASE_URL` and `KAFKA_BROKERS`, then run from the emergency-core directory:

```sh
node storage/review-consumer.js
```

Use only a disposable broker and database with synthetic candidates. The consumer starts from the beginning when its group has no offset. It stops processing on invalid or conflicting messages; recovery requires manual investigation. Review decisions do not trigger replay or dispatch. The broker integration test checks storage and offset acknowledgement, consumer restart, and redelivery after a decision. These are disposable CI tests, not faculty-supervised research verification.

## Review workflow checks

The command parser and workflow have synthetic unit cases in `review-workflow.test.js`. They cover bounded list defaults, complete decision arguments, reader routing and rejection before storage access. These tests run in the synthetic PostgreSQL workflow alongside the database-backed review queue and broker consumer tests.

The review queue and incident-history consumer are separate experiments. A review decision is not a lifecycle transition, an instruction to dispatch, or proof of operator identity. Do not connect either consumer to live data.

## Phase 1 handoff

Implementation work and verification are tracked separately:

- Synthetic Kafka topics and deterministic worker: implemented.
- Synthetic incident history and transactional adapter: implemented.
- Candidate and review queue consumers: separate optional paths.
- Manual review CLI and decision storage: implemented for disposable data.
- Disposable CI: covers PostgreSQL review persistence, concurrent decisions, broker storage/offset acknowledgement, consumer restart, and decided-item redelivery.
- Faculty-supervised research verification and independent failure injection: deferred until adviser engagement.
- Production identity, authorization, retention, recovery and operational approval: outside this synthetic milestone and not implemented.

Keep the runtime research verification pause in place. Do not mark the milestone verified based on CI or unit cases alone.

## Read-only review viewer

Open `storage/viewer/index.html` in a browser. Export a list or one review from the CLI, then select the JSON file in the viewer:

```sh
node storage/review-cli.js list pending 50 > reviews.json
node storage/review-cli.js get 1 > review-detail.json
```

Use an existing ID for the detail export. The list contains summary fields; the detail export includes the payload and any recorded decision. The viewer reads the selected file locally and does not connect to the database or Kafka. It cannot change decisions. It rejects invalid or duplicate records, limits exports to 2 MB and 1,000 reviews, and displays data as text. Use synthetic data only. Do not publish exported files or use this viewer for real patient information.

## Synthetic outbox delivery semantics

The outbox publisher selects a pending row in a database transaction, sends it to Kafka with all-replica acknowledgements requested, then marks the row published and commits. A later stage for the same event remains pending until earlier stages have been marked published. Other events may progress independently.

Delivery is at least once, not exactly once. If Kafka accepts a message but the acknowledgement is lost, or the process stops before the database commit, the row can be sent again. A database rollback cannot undo a Kafka send. The event ID remains the message key across retries; consumers must handle duplicates and reject conflicting content for the same event ID. A key alone does not deduplicate messages.

The disposable broker/database integration test covers acknowledgement loss, a publisher process killed after sending, retry of pending rows, and duplicate candidate consumption without a second incident-history entry. These checks do not establish exactly-once delivery or prove recovery from every outage. The test is synthetic only; operational recovery and independent failure injection remain deferred.
