# Database security model

Status: target security requirements for the domain database architecture. Implement and test these controls before any live or partner data is introduced.

## 1. Threat boundary

Separate databases reduce exposure only when credentials, network paths, keys, administration and backups are also controlled. Identity, profile, organisation, clinical records, blood, appointments, pharmacy, notifications, audit and Emergency Core have distinct ownership boundaries. The application may remain a modular monolith but must not use one unrestricted credential for all stores.

## 2. Database identities and privileges

- Create a distinct runtime login for each service/module and each database it owns.
- Runtime roles must not own tables, create schemas or roles, change extensions or bypass row-level security.
- Keep migration, runtime, backup and administrator identities separate.
- Use non-login permission roles for reusable grants. Give each runtime login only the grants it requires in its own database.
- Revoke PostgreSQL's default `CONNECT` and `TEMPORARY` privileges from `PUBLIC` on each domain database. Grant `CONNECT` only to the designated runtime groups, the migration operator and separately approved administrators. A blood patient, coordinator or hospital login must not be able to connect to identity or organisation databases.
- Never use a superuser, cluster administrator, schema owner or migration identity from application code.
- Use separate outbox-publisher and consumer credentials. A publisher accesses only its domain's outbox.
- Prefer restricted functions for sensitive operations where direct table grants would expose excess columns.
- Review effective grants whenever tables, columns, functions or workers change.

PostgreSQL row-level security and column grants are additional controls inside a domain. They do not replace application authorization. Table owners and superusers can bypass ordinary row policies.

## 3. Network and connection boundaries

- Keep databases on private network segments; never expose database ports to the public internet.
- Allow inbound connections only from the owning service and deployment environment.
- Use TLS and verify server identity where supported.
- Never expose connection strings or credentials in browser code, static hosting or client-side build variables.
- Set connection, statement and idle-transaction limits; use bounded pools and reset transaction context.
- Treat a shared local PostgreSQL server as a development convenience, not physical isolation.

## 4. Identity and authorization

The identity database resolves a verified identity-provider issuer/subject pair to an opaque person UUID. Domain services receive a trusted server-side principal and validate permissions relevant to their data. They must not query identity tables directly or accept person IDs or role values from browser input as proof.

Organisation memberships and professional verification are owned by the organisation database. Clinical operations additionally require the current care relationship, purpose and applicable consent. A person UUID or professional credential alone is insufficient.

Do not expose a generic API that returns every profile, membership, clinical record and request associated with a person UUID. Return only the narrow projection required for the active task.

## 5. Cross-domain data flow

- No cross-database foreign keys or direct cross-domain table writes.
- Use narrow APIs for current authorization and directory facts.
- Use versioned events for asynchronous updates; publish only committed domain changes.
- The owning domain writes its business change and outbox entry in one local transaction.
- Consumers validate schema versions, deduplicate event IDs and commit effects to their own database.
- Design retries and reconciliation for delayed, duplicate or lost events.
- Do not use distributed transactions across databases.
- Keep event payloads minimal; avoid C2/C3 information unless specifically reviewed and required.

## 6. Encryption and secrets

Encrypt database connections in transit and sensitive data volumes/backups at rest. Keep keys in a managed key service or protected secret manager, not beside encrypted data. Restrict and audit key use. Use separate keys or key policies for identity, clinical and Emergency Core where supported.

Store session and CSRF tokens only as cryptographic hashes where feasible. Keep signing keys, provider secrets and passwords out of source control, logs, browser storage and error messages. Define and test rotation and revocation.

## 7. Backups and recovery

Each domain owns an independent backup and restore plan. Define recovery point/time targets from service responsibilities; encrypt backups; restrict backup access separately from runtime identities; document retention/deletion; restore into an isolated environment using synthetic data; verify keys, credentials, network rules and application versions; reconcile outbox events after restore; and monitor backup failures. Test one-domain restore without overwriting another domain's data.

A backup is another copy of sensitive information and requires the same or stronger protection.

## 8. Audit and monitoring

Record minimal security metadata: actor/service reference, database/domain, action, target reference, outcome, timestamp and correlation ID. Do not log passwords, tokens, clinical note bodies, document bytes or unnecessary personal data.

Keep domain-local history with the source transaction where required. Forward audit events through a durable outbox to a separately permissioned audit store. Restrict audit readers, prevent ordinary update/delete, monitor missing event delivery and define retention/export controls.

Monitor availability, connection exhaustion, slow queries, rejected connections, privilege changes, backup failures, restore-test age, migration status, outbox age and consumer lag. Monitoring must not expose patient or authentication details.

## 9. Required isolation tests

Test using actual runtime credentials:
- Each service performs only its documented reads and writes.
- A service cannot connect to another domain database.
- Runtime logins cannot create users, schemas or tables or alter grants.
- Revoked users/memberships lose access on the next protected request.
- A patient cannot read another patient's request or clinical record.
- A clinician without a permitted care relationship cannot read that patient's record.
- A coordinator cannot read another organisation's queue.
- A notification worker cannot read clinical notes or change blood workflow state.
- An audit reader cannot alter audit events.
- Duplicate events and worker restarts do not duplicate business effects.
- Independent restore preserves domain boundaries.
- A failure or credential rotation in one domain does not grant fallback access to another.

A boundary is not complete until denied-access tests, backup restore evidence and an operational owner are recorded.

## 10. Current implementation gap

The identity, organisation, blood and notification migration sets now revoke default database connection access from PUBLIC and grant CONNECT only to their designated runtime groups and migration operator. The patient, coordinator, hospital and outbox-publisher logins are separated within the blood database. Notification has distinct recipient and worker logins, with a recipient row-level policy and column-limited worker writes. The optional isolated integration test checks cross-database CONNECT privileges as well as table-level and row-level isolation. The legacy combined-schema migrations remain only for regression tests. Production logins, secret provisioning, network rules and independent deployment placement have not been configured.
