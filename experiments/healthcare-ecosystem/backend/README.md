# Healthcare backend foundation

This directory contains the backend foundation for the healthcare ecosystem. It uses fictional data and is not a live healthcare service or a public authenticated API.

## Separate domain and workload connections

Identity, organisation and blood have separate PostgreSQL databases and migration histories. Within the blood database, patient, coordinator and hospital workloads use separate PostgreSQL login identities so one request path does not inherit the other roles' grants.

| Workload | Runtime URL |
| --- | --- |
| Identity | `RAKSHAK_IDENTITY_DATABASE_URL` |
| Organisation | `RAKSHAK_ORGANISATION_DATABASE_URL` |
| Blood patient | `RAKSHAK_BLOOD_PATIENT_DATABASE_URL` |
| Blood coordinator | `RAKSHAK_BLOOD_COORDINATOR_DATABASE_URL` |
| Blood hospital | `RAKSHAK_BLOOD_HOSPITAL_DATABASE_URL` |

The three blood URLs point to the same database but must use three different login users. Identity, organisation and blood database names must be distinct. A single local PostgreSQL server can host the three logical databases for development; it remains a shared server-level failure boundary.

Use separate migration URLs `RAKSHAK_IDENTITY_MIGRATION_DATABASE_URL`, `RAKSHAK_ORGANISATION_MIGRATION_DATABASE_URL` and `RAKSHAK_BLOOD_MIGRATION_DATABASE_URL`, then run `npm run migrate:domains`. Migration credentials must never be used by the application.

The old combined-schema migrations remain only for the synthetic regression suite. The multi-database integration test provisions three disposable databases and exercises the split identity, organisation and blood path.

## Separate domain and workload connections

Identity, organisation and blood use separate PostgreSQL databases and migration histories. Within the blood database, patient, coordinator, hospital and outbox publisher operations use four different PostgreSQL login identities so one workload does not inherit the other workloads' grants.

| Workload | Runtime URL |
| --- | --- |
| Identity | `RAKSHAK_IDENTITY_DATABASE_URL` |
| Organisation | `RAKSHAK_ORGANISATION_DATABASE_URL` |
| Blood patient | `RAKSHAK_BLOOD_PATIENT_DATABASE_URL` |
| Blood coordinator | `RAKSHAK_BLOOD_COORDINATOR_DATABASE_URL` |
| Blood hospital | `RAKSHAK_BLOOD_HOSPITAL_DATABASE_URL` |

The three blood URLs point to the same logical database but must use three different PostgreSQL login users. Identity, organisation and blood database names must be distinct. A single local PostgreSQL service can host these three databases for development; they still share a server-level failure boundary.

Use the separate migration URLs `RAKSHAK_IDENTITY_MIGRATION_DATABASE_URL`, `RAKSHAK_ORGANISATION_MIGRATION_DATABASE_URL` and `RAKSHAK_BLOOD_MIGRATION_DATABASE_URL`. Run `npm run migrate:domains`. Migration credentials must never be used by the application.

## What is implemented

- PostgreSQL schema migrations for platform identity references, organisation memberships, facilities, blood requests, request history, outbox events, notification records, public content and local access status.
- A migration runner for isolated development databases.
- Transactional blood-request submission and state transitions. In the current synthetic prototype, request changes, history entries and outbox events are written in the same local database transaction. The target architecture keeps these records and the outbox in the separate blood-coordination database; the current combined migration set is transitional.
- Patient-scoped request history and detail operations.
- Organisation-scoped coordinator queue, detail and transition operations.
- Facility-scoped hospital read operations.
- Database-backed membership authorization that checks person, role, organisation or facility scope, status and validity dates.
- A provider-neutral identity-context resolver, trusted route-context builder and authenticated blood-route composition adapter.
- A database security bootstrap with non-login permission roles, column-level grants, row-level security and restricted outbox functions.
- Unit tests and isolated PostgreSQL integration tests using synthetic identities and records.

The identity resolver accepts only the result of an injected session-verification adapter. It calls the restricted `platform.resolve_active_identity` database function with the verified provider issuer and subject. The runtime resolver role can execute this function but cannot directly read identity-link subject/status columns or person access status. A separate non-login function-owner role has only the column reads needed for the lookup; it has no schema-creation permission after installation and no row-security bypass. The function returns only the local person UUID for an active identity link attached to an active person. The resolver then loads active memberships. The route-context builder rechecks selected memberships before staff operations. The authenticated route adapter strips unapproved identity and actor fields from request bodies.

These modules establish server-side boundaries; they do not create or verify a real login session.

## What is not connected

- No identity provider has been selected or configured.
- No real OIDC callback, token verifier, application session store, login or logout endpoint, session cookie, CSRF protection, account-linking or account-recovery process is implemented.
- The patient, coordinator and hospital route factories and authenticated route adapter remain unmounted.
- The public HTTP server serves public content and fictional previews only. It does not expose protected patient or staff operations.
- No real patient or staff data, hospital or Red Cross integration, notification delivery, SMS, phone calls or emergency dispatch is enabled.
- A broker-neutral worker composition accepts a Kafka-compatible client for outbox publication and notification consumption. A KafkaJS client factory is available for local integration; the application does not start it automatically. Notification planning does not send messages.
- The browser interface is not connected to these protected backend operations.

Do not mount the protected route factories or use real patient information until the identity, session, browser-security, partner and operational requirements have been implemented, tested and reviewed.

## Run the tests

Use Node.js 20 or later.

From this directory:

```sh
npm test
```

The unit suite uses Node's built-in test runner.

The PostgreSQL integration suite is separate:

```sh
npm run test:integration
```

Run it only with a disposable, isolated test database. Never point integration tests or migration experiments at a shared, production or personal database. The integration tests use fictional records and verify database behavior; they do not establish clinical safety or readiness for deployment.

The public-content server can be started with:

```sh
npm run start:public
```

This starts the public-content/preview server only. It does not mount the protected patient or staff route factories.

## Database and privilege model

Apply numbered migrations in order to an empty, isolated development database after reviewing the SQL. The database security bootstrap at `security/001_runtime_roles.sql` is separate from the numbered migrations. It creates permission roles, not application login credentials.

The bootstrap must be applied by a privileged database operator after the schema has been reviewed. Create a separate runtime login for each workload and grant only its matching non-login permission role. Do not create one blood login that inherits patient, coordinator and hospital permissions. Never grant an application login the outbox function-owner role or its `BYPASSRLS` privilege.

Row-level policies use transaction-local context. A future application must set that context from the verified server-side person and membership, inside the same transaction that performs the protected operation. Browser parameters, headers or request-body fields must never be used as the source of authorization context.

The outbox publisher is restricted to fixed-purpose database functions for claiming pending events and recording publication outcomes. This does not publish to Kafka by itself.

## Security requirements before route mounting

Follow [Sign-in and session security](../SESSION_SECURITY.md) and the [identity-provider evaluation](../IDENTITY_PROVIDER_EVALUATION.md) before choosing a provider or adding a production session implementation.

The remaining gates include:

1. Select and configure an established identity provider after a synthetic proof of concept.
2. Implement and test provider response validation, application sessions, rotation, expiry, revocation and logout.
3. Add secure cookie settings, CSRF tokens, exact origin checks, restricted CORS and rate limits for authentication and recovery flows.
4. Prove that browser-supplied person, membership, organisation and actor values cannot override the verified server-side context.
5. Add HTTP-level integration tests for missing, invalid, expired and revoked sessions and for membership changes that occur after sign-in.
6. Mount only the routes whose authentication, authorization and database-policy tests pass.
7. Connect outbox publication, idempotent consumers and simulated notification delivery separately. Keep real delivery disabled until recipient consent, partner ownership and escalation procedures are approved.

See the [healthcare implementation plan](../IMPLEMENTATION_PLAN.md), [acceptance plan](../ACCEPTANCE_PLAN.md), [relational model](../RELATIONAL_MODEL.md) and [system architecture](../../../ARCHITECTURE.md) for the wider platform sequence.

## Blood event worker

The worker in `src/events/blood-worker.js` accepts a Kafka-compatible client, a database pool, a topic, a consumer group ID and a recipient resolver. It connects the producer and consumer and exposes `publishBatch` and `stop`. The caller controls the publication schedule and shutdown.

The consumer commits the next offset after processing. Failed messages are not committed. A new group reads retained messages from the beginning. Duplicate notification plans are handled by the existing database uniqueness constraint.

Unit tests use fake clients. Optional local broker integration tests are also available. Retry and failed-message handling, operational monitoring and deployment configuration remain outstanding. Do not use this worker with real patient information.

## Local Kafka round trip

Install the backend dependencies with `npm install` from this directory. The KafkaJS version matches the Emergency Core experiment. The local broker compose file is in `experiments/emergency-core/compose.yaml`.

The optional integration test uses a unique synthetic topic and consumer group. Set `RAKSHAK_TEST_KAFKA_BROKER` to the local broker address (for example `localhost:9092`) before running `npm run test:integration`. Without this variable the Kafka test is skipped. Use only an isolated local broker. The test uses a simulated outbox pool, not a real database, and removes its test topic afterward. It does not test actual notification delivery.

The worker is not started by the public API.

## PostgreSQL and Kafka integration

The optional `integration/blood-outbox-kafka.test.js` test creates an isolated PostgreSQL database and a unique Kafka topic. It submits a fictional blood request, publishes its outbox event, waits for a notification plan, and checks that replaying the event does not create a second plan.

Set both `RAKSHAK_TEST_POSTGRES_URL` and `RAKSHAK_TEST_KAFKA_BROKER` before running `npm run test:integration`. The database connection must be able to create and drop test databases. Use only isolated local services. Without both variables, this test is skipped. The test removes its database and topic afterward.

This test does not verify live delivery or recovery from a failed consumer. Failed-message recovery and operational monitoring remain future work.

## Recovery checks

The publisher test models a broker failure after one event has been sent. The database transaction rolls back, so the next publication attempt sends the first event again along with the remaining event. Consumers must tolerate this duplicate.

The consumer test models a temporary recipient lookup failure. The offset stays uncommitted until the same message is processed successfully. The test invokes the handler again explicitly; it does not prove that a running Kafka consumer automatically recovers.

Run `npm test` for these simulated recovery checks. A real broker restart test, retry scheduling, failed-message handling and operational monitoring are still outstanding.
