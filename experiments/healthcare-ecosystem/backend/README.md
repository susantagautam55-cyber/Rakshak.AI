# Healthcare backend foundation

This directory contains the synthetic backend foundation for the healthcare ecosystem. It is not a live healthcare service or a public authenticated API.

## Separate domain and workload connections

Identity, organisation, blood and notification use separate PostgreSQL databases and migration histories. Blood and notification have distinct workload logins and permission groups inside their respective databases.

| Workload | Runtime connection variable | Permission group |
| --- | --- | --- |
| Identity | `RAKSHAK_IDENTITY_DATABASE_URL` | `rakshak_identity_runtime` |
| Organisation | `RAKSHAK_ORGANISATION_DATABASE_URL` | `rakshak_organisation_runtime` |
| Blood patient | `RAKSHAK_BLOOD_PATIENT_DATABASE_URL` | `rakshak_blood_patient_runtime` |
| Blood coordinator | `RAKSHAK_BLOOD_COORDINATOR_DATABASE_URL` | `rakshak_blood_coordinator_runtime` |
| Blood hospital | `RAKSHAK_BLOOD_HOSPITAL_DATABASE_URL` | `rakshak_blood_hospital_runtime` |
| Blood outbox publisher | `RAKSHAK_BLOOD_OUTBOX_DATABASE_URL` | `rakshak_blood_outbox_publisher_runtime` |
| Notification recipient inbox | `RAKSHAK_NOTIFICATION_RECIPIENT_DATABASE_URL` | `rakshak_notification_recipient_runtime` |
| Notification worker | `RAKSHAK_NOTIFICATION_WORKER_DATABASE_URL` | `rakshak_notification_worker_runtime` |

The four blood workload URLs must point to the same logical database but use four different PostgreSQL login users. The two notification URLs must point to one notification database but use different login users. All eight runtime usernames must be distinct across the PostgreSQL cluster. Identity, organisation, blood and notification database names must be distinct.

A single local PostgreSQL service can host these four logical databases for development. They still share a server administrator and server-level failure boundary. This is not physical isolation.

### Migration and login setup

Use separate elevated migration URLs:

- `RAKSHAK_IDENTITY_MIGRATION_DATABASE_URL`
- `RAKSHAK_ORGANISATION_MIGRATION_DATABASE_URL`
- `RAKSHAK_BLOOD_MIGRATION_DATABASE_URL`
- `RAKSHAK_NOTIFICATION_MIGRATION_DATABASE_URL`

Apply the domain migrations:

```sh
npm run migrate:domains
```

After all four migrations complete, run `security/002_runtime_logins.sql` once as a privileged PostgreSQL operator. It creates eight limited LOGIN roles and grants each its matching non-login permission group. The notification recipient login cannot create plans or update delivery outcomes. Set each login password out of band using a protected secret manager or the interactive psql `\password role_name` command. No passwords are stored in this repository.

Migration credentials are separate from runtime credentials and must never be used by the application. The old combined-schema migrations under `backend/migrations/*.sql` remain only for the earlier synthetic regression suite; do not run them against the new domain databases.

## What is implemented

- Separate identity, organisation, blood and notification migration histories.
- Eight separate runtime connection pools with checks for unique database targets and login names.
- Identity lookup against the identity database and membership/directory access through the organisation database.
- Blood request, transition, business outbox and selected audit-outbox writes within the blood database.
- Separate patient, coordinator, hospital and outbox-publisher runtime credentials.
- Opaque cross-domain references without foreign keys or joins into identity or organisation tables.
- Database-level CONNECT restrictions and table-level permission groups with row-level policies.
- Notification worker and recipient permissions are separate; recipient RLS scopes the inbox to the authenticated person's transaction context. The `personId` passed to inbox operations must come from the server-trusted principal created by the verified identity/session boundary, never from a browser parameter or request body.
- Notification plan deduplication, status recording, inbox views and read receipts use the separate notification database; selected audit events are written in the same local transactions. No delivery provider is configured.
- Identity session creation, rotation and revocation write selected audit records in the identity database in the same transaction.
- Application roles can insert only their domain-approved audit event types; they cannot read, update or delete source audit-outbox rows.
- Unit tests and an optional four-database integration test using fictional records.

The integration tests create four disposable databases and check the synthetic patient/coordinator/hospital flow, notification plan deduplication, worker/recipient privilege separation, recipient inbox scoping, read receipts, source audit-outbox insertion and denial of audit-row reads, missing cross-domain tables and database CONNECT privileges. Integration files run sequentially because PostgreSQL roles are cluster-wide and the test server is shared. Integration files run sequentially because PostgreSQL roles are cluster-wide and the test server is shared. It closes the connection pools before dropping the temporary databases.

## What is not connected

- No identity provider has been selected or configured.
- No real OIDC callback, token verifier, login/logout HTTP endpoint, browser cookie-setting, CSRF middleware or account-recovery process is connected.
- Patient, coordinator and hospital route factories remain unmounted.
- Appointment, pharmacy, person profile and clinical records have not yet been migrated to their own runtime stores. The central audit database and relay are not implemented; source-local audit outboxes exist only in Identity, Blood and Notification.
- The public HTTP server serves public content and fictional previews only.
- No real patient or staff data, hospital or Red Cross integration, notification delivery, SMS, calls or emergency dispatch is enabled.
- Kafka publication and consumer processing are not connected as live healthcare integrations.

Do not mount protected routes or use real patient information until identity, session, browser-security, partner and operational requirements have been implemented, tested and reviewed.

## Run tests

Use Node.js 20 or later. From this directory:

```sh
npm test
npm run test:integration
```

Set `RAKSHAK_TEST_POSTGRES_URL` to a disposable PostgreSQL administrative URL before running integration tests. They create and remove temporary databases. Never point integration tests or migration experiments at a shared, production or personal database. The tests use fictional records and do not establish clinical safety or deployment readiness.

## Security notes

- Migration credentials are never used by application code.
- Every runtime workload has a distinct login and only its matching non-login permission group.
- Never grant an application login the blood outbox-owner role or its `BYPASSRLS` privilege.
- PostgreSQL database CONNECT privileges are revoked from PUBLIC and granted only to the owning domain/workloads and migration operator.
- Row-level policies are defense in depth. The server derives transaction-local context from verified identity and organisation membership; browser values are not authorization context.
- Each domain commits its business change and outbox event in one local transaction.
- Cross-domain work uses narrow APIs or versioned events, not database joins or distributed transactions.
- Local logical databases share a server-level compromise and recovery boundary.
