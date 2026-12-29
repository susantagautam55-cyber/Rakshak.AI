# Audit event architecture

Status: proposed design with synthetic source-side groundwork. Identity, Blood and Notification now write selected audit events to local outboxes inside their source transactions. No central audit database, relay, publisher or audit reader is implemented. This does not authorize live patient data or a production audit service.

## Purpose

The audit store is for cross-domain security, authorization and accountability events. It is not a second copy of each domain's business tables and it is not a general application log.

The owning domain remains authoritative for its business history:

- Identity owns session lifecycle records in `platform.session_event`.
- Blood owns request transitions and its domain outbox.
- Notification owns notification attempts and inbox read receipts.
- Organisation will own membership and verification history as those workflows are implemented.

The audit store may later receive a minimal event describing an action or access decision. It must not become the authority for a blood request, session or notification state.

## Events that may belong in the audit store

Use a defined event contract for events such as:

| Area | Example event | Minimum evidence |
| --- | --- | --- |
| Identity | Sign-in accepted or rejected, session created, rotated or revoked, identity link added or disabled | Actor reference if known, event type, outcome, reason code and correlation ID |
| Organisation | Membership granted, role changed, suspended or revoked; professional verification changed | Actor, target membership, organisation reference, operation, outcome and reason |
| Authorization | Access granted or denied for a protected resource | Actor, resource type and opaque resource ID, operation, outcome, policy reason and correlation ID |
| Sensitive data access | An approved read, change or export of a sensitive record | Actor, purpose code, opaque record reference, operation and outcome; never the record content |
| Platform administration | A privileged configuration or access-control change | Administrator reference, action, affected scope and result |

Business events that already have an authoritative history should not be copied wholesale. A central audit record may refer to the source event ID and summarize the action, but the business domain remains the source of truth.

A failed or denied action can be important even though it did not change business state. Event contracts must cover these cases explicitly; a business outbox alone will not automatically capture every denied read or access attempt.

## Event envelope and data minimisation

The initial envelope should use explicit, versioned fields rather than accepting arbitrary request bodies:

- Globally unique event ID and stable source event ID.
- Source domain, event type and schema version.
- Event occurrence time from the source and audit ingestion time.
- Actor type (person, service or system) and an opaque actor reference where available.
- Optional subject, organisation and resource references where needed.
- Operation, outcome and a controlled reason code.
- Correlation and request references for joining events from one workflow.

Opaque identifiers are still linkable and may reveal care activity. Treat audit metadata as personal or sensitive according to the source domain.

Do not store passwords, session or CSRF tokens, cookies, provider assertions, API keys, database credentials, raw rate-limit subjects, full request or response bodies, names, phone numbers, addresses, document contents, diagnoses or clinical notes. Do not add a raw IP address or user-agent field without a defined security purpose, retention rule and privacy review. Detailed debugging logs remain a separate operational logging concern.

Avoid a general-purpose `jsonb` payload that can quietly accumulate personal or clinical data. Add a typed field only when an approved event contract requires it.

## Reliable delivery boundary

A source domain must first write its event to a domain-local audit outbox in the same database transaction as the action or access decision being audited. This keeps the action and the evidence of that action on one transaction boundary.

The intended flow is:

1. The source domain validates and performs its operation.
2. The source transaction writes the business change (where applicable) and the minimal audit-outbox event together.
3. A relay publishes the committed outbox event to the approved transport.
4. The audit consumer validates the envelope and inserts it into the audit database.
5. The consumer commits its broker offset or source acknowledgment only after the audit insert commits.
6. A repeated event is safe because the audit database enforces a unique source event ID.

Kafka transports the event; it is not the audit store. Do not use a distributed transaction across a source database and the audit database. Keep pending outbox records for retry and reconciliation; do not silently discard an event because the audit consumer is unavailable.

If a policy requires an access event to be durable before a sensitive read is returned, the read and its audit-outbox insert must be handled in one source-database transaction. Define whether that operation fails closed when the outbox cannot be written. This is a policy decision for the responsible service owner, not a generic logger setting.

### Existing source readiness

| Source | Existing records | Missing handoff |
| --- | --- | --- |
| Identity | Session creation, rotation and revocation | Local audit outbox is written with session lifecycle changes; failed sign-ins and identity-link changes are not fully represented |
| Organisation | Membership and facility state | No audit outbox yet; membership-change events remain unimplemented |
| Blood | Request submission and transition events | Local audit outbox is written with request/outbox transactions; protected reads and denied access are not yet captured |
| Notification | Plan creation, delivery outcomes, inbox views and read receipts | Local audit outbox records these selected actions; provider delivery and broader access events are not implemented |

Do not add a direct synchronous write from these services into the central audit database as a shortcut. Extend and test the source-owned outbox boundary for additional event types before adding a central relay.

## Database roles and integrity

When the audit database is approved, use a non-login table owner and separate source-specific writer identities. Identity, Organisation, Blood and Notification writers must not share one login.

Each writer may insert only events tagged for its own source domain. Writers must not read audit history and must not update or delete events. A separate read-only role is used by a narrowly scoped audit-review service; it is not a general application role. Retention and archive operations use a separate, explicitly controlled identity.

A database grant cannot make records absolutely immutable against a database owner or superuser. Production tamper evidence needs separately administered backups or an immutable archive, integrity verification and monitoring of privileged access. Do not describe a table as tamper-proof merely because ordinary runtime roles lack `UPDATE` and `DELETE`.

## Retention and review

No retention period, legal hold process, archive format, data location or audit-reader permission has been approved. Do not create an automatic deletion job or expose an audit-search endpoint until the responsible organisation and applicable privacy, security and records requirements are known.

Audit queries can themselves expose sensitive relationships. Scope them by a defined review purpose, record the reviewer access, limit exports and protect the audit database and its backups.

## Implementation order

1. Approve the event fields, event types, retention approach and authorized readers.
2. Extend the source-local outboxes to additional domains and security events that have an approved purpose.
3. Test source-side commit/rollback, duplicate prevention and outbox retry behaviour independently.
4. Create the audit database with source-specific writer roles, append-only runtime permissions and integration tests.
5. Add an idempotent relay with retry, quarantine and reconciliation procedures.
6. Add a restricted review interface only after the reader role and audit-of-audit access have been designed.
7. Review independent backup, restore, archive integrity and privileged-administrator controls before live use.

## Current decision

Keep the audit database in the target architecture, but do not create it in this implementation batch. Identity, Blood and Notification now have append-only source-owned audit outbox tables with restricted insert grants and row-level checks. Application roles cannot read or modify these outbox rows. There is no relay or central consumer yet, so events remain in their source databases until a separately reviewed publisher and audit store are implemented. The next prerequisites are an approved event contract and retention policy, followed by the central audit store and idempotent relay.
