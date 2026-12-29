# Healthcare feature and database mapping

Status: accepted target-architecture mapping with synthetic implementation groundwork. This document defines database ownership boundaries; it does not mean every database is provisioned or that real patient information may be used.

The root [architecture](../../ARCHITECTURE.md), [decision register](../../ARCHITECTURE_DECISIONS.md) and [roadmap](../../ROADMAP.md) define the overall target and implementation order.

## Ownership rule

Each bounded domain owns a separate database, migration history, runtime credentials, data-access layer, monitoring, backup and restoration procedure. The boundary follows the data and operational owner, not the page or role that displays it. A module must not read or write another domain's tables directly.

PostgreSQL is the initial candidate for transactional relational data. Several separate databases may use the same engine; choosing a different engine for every domain is not a security objective. Private object storage holds approved binary files. Kafka carries versioned events and is not a source-of-truth database. Specialist stores may be evaluated when future workloads justify them.

## Feature-to-database map

| Domain | Authoritative records | Initial technology | Current status |
| --- | --- | --- | --- |
| Identity | Person UUID, external identity links, account state, sessions, revocation and recovery metadata | Dedicated PostgreSQL database | Separate identity migrations and runtime pool implemented; integration-tested with synthetic data |
| Person profile | Minimum display name, contact channels and communication preferences | PostgreSQL | Not implemented as a persistent domain |
| Organisation and directory | Organisations, facilities, service listings, staff memberships, professional verification references | Separate PostgreSQL database | Separate organisation migrations and runtime pool implemented; integration-tested with synthetic data |
| Clinical records | Patient encounters, notes, observations, allergies, medication statements and approved document metadata | Separate PostgreSQL database; private encrypted object storage for approved files | Not implemented; gated pending a defined use case and review |
| Blood coordination | Blood requests, facility and receiving-service references, assignments, transitions, history and blood outbox | Separate PostgreSQL database | Separate blood migrations and runtime pool implemented; request/history/outbox integration-tested with synthetic data |
| Appointments | Slots, capacity, requests, reservations, confirmations, cancellations and visit status | Separate PostgreSQL database | Browser preview only |
| Pharmacy | Catalogue, stock ledger, supplier references, order and fulfilment state | Separate PostgreSQL database | Static preview only |
| Notifications | Intent, opaque recipient reference, delivery outcome, inbox read state and deduplication | Separate PostgreSQL database | Separate migration history and worker/recipient runtime pools implemented; synthetic RLS integration-tested; no delivery provider is connected |
| Audit | Minimal security, authorization and workflow audit events | Separate append-oriented database/store | Selected source-local outboxes for Identity, Blood and Notification are implemented; central audit database and relay are not implemented |
| Emergency Core | Incident, review and emergency workflow state | Separately owned PostgreSQL database and restricted Kafka namespace | Separate synthetic experiment |
| Document objects | Approved document bytes with opaque key and domain-specific access control | Private encrypted S3-compatible object storage | Not enabled; no hospital-slip upload in the first workflow |

Do not create every database now. Build only the domains required by the active synthetic workflow; keep future domains documented and gated.

## Identity, patient and clinician separation

Every individual has one permanent opaque person UUID. The identity database owns that UUID and maps a verified identity-provider issuer and subject to it. It stores account access and session/security data, but not clinical records, clinician credentials, staff memberships or general profile/contact information.

The profile database owns the minimum user-facing profile and contact preferences. The organisation database owns clinician and other staff memberships, facility relationships and professional-verification status. The clinical database owns patient care information. These are separate domains with separate access paths.

A clinician who also uses patient features has the same person UUID as their patient-facing account. Clinician status comes from verified professional information and an active organisation membership. Clinical-record access additionally requires a current care relationship, defined purpose and applicable consent. A doctor is an authorised actor in a care workflow, not the owner of a private copy of each patient's record.

A patient UUID, request ID, appointment ID or other identifier is never proof of authorization. Each domain API verifies the authenticated actor, relationship, purpose, consent and permitted operation.

## Blood coordination: first integrated workflow

The first backend workflow is blood coordination. Its database owns only the workflow information needed to submit, route and track a request: opaque patient reference, requesting hospital facility reference, receiving blood-service organisation reference, idempotency key, lifecycle state, assignment and transition history, and minimal outbox references.

The current synthetic workflow does not collect blood group, diagnosis, phone number, medical history or medical documents. The requester obtains the hospital slip outside the application and presents it for in-person review. Do not implement slip upload or automated slip verification in this milestone. The blood database is not a clinical record store and does not determine compatibility or blood availability.

## Cross-domain rules

1. No cross-database foreign keys. Store opaque references and validate them through the owning domain's API or reviewed event contract.
2. No direct cross-domain table reads or writes. A blood service does not query identity or organisation tables.
3. No application-wide join across domain databases. Compose views through narrowly scoped APIs.
4. No distributed transaction across databases. Each domain commits its own state and outbox entry in one local transaction.
5. Events contain minimal data, stable event IDs, schema versions, aggregate references and correlation IDs. Avoid names, phone numbers, health notes and documents.
6. Consumers are idempotent and can retry without duplicating business effects.
7. A notification receipt is not staff acknowledgment and does not change request state.
8. Audit events are delivered to the separate audit boundary through a durable outbox or equivalent handoff.
9. Credentials, keys, backups and restore permissions are scoped to each domain.
10. Browser code never receives database credentials and never connects directly to a database, object store or Kafka broker.

## Local and production deployment

For low-resource local development, one PostgreSQL service may host separate logical databases with separate runtime login credentials and role grants. Run only the domains under development. Do not start a separate server or container for every domain on a 4 GB machine.

This is logical database and credential separation, not physical isolation: a shared administrator, host or storage compromise could reach all logical databases.

CI must use disposable databases or isolated test services and remove them after testing. Use synthetic data only.

Before live patient or partner data is introduced, identity, clinical records and Emergency Core must use independent physical deployments or equivalent separately administered boundaries. Each other domain remains its own database. Any shared managed cluster for non-clinical domains must be justified by a threat model and retain separate credentials, network policies, key access, backups and recovery tests.

## Current prototype transition

The legacy combined-schema migration set remains for regression tests only. The new domain migration set creates independent identity, organisation, blood and notification databases, with separate runtime pools, role grants and a synthetic integration workflow. Four blood workload identities (patient, coordinator, hospital and outbox publisher) use separate logins and permission groups. Notification uses separate worker and recipient logins; RLS restricts recipients to their own sent in-app items. The runtime-login provisioning SQL has been added but has not yet been applied to a production server. No production databases or passwords have been provisioned.

Before live service or partner data:
- Provision the identity, organisation, blood and notification databases in the reviewed deployment environment; apply their migration histories and runtime role grants.
- Keep identity and session tables behind the identity database boundary, and organisation, facility and membership tables behind the organisation database boundary.
- Keep requests, transitions and the blood outbox in the blood database.
- Keep notification attempts and inbox read state in the notification database. Before provider delivery is introduced, add provider-specific receipts, retry controls, consent rechecks and operational escalation rules.
- Extend source-owned audit outboxes to additional approved event types and domains; then implement the central audit database and idempotent relay after event, retention and reader policies are approved. Follow the [audit event architecture](AUDIT_ARCHITECTURE.md).
- Use the organisation directory API for destination validation and display-name hydration; keep the blood query layer free of organisation/identity joins.
- Apply the runtime login provisioning SQL in the approved environment, set each password out of band, restrict CONNECT grants and test that each login cannot connect to another domain database.
- Test revocation, membership changes, partial failure, outbox retries, reconciliation, backup and restoration.

Do not copy the current prototype database into production unchanged. Do not claim that a domain database is implemented until its database, migrations, runtime credentials and isolation tests exist.

## Related documents

- [Database boundaries](DATABASE_BOUNDARIES.md)
- [Data classification](DATA_CLASSIFICATION.md)
- [Database security model](DATABASE_SECURITY_MODEL.md)
- [Audit event architecture](AUDIT_ARCHITECTURE.md)
- [Healthcare domain model](DOMAIN_MODEL.md)
- [Healthcare relational model](RELATIONAL_MODEL.md)
- [Access-control matrix](../../ACCESS_CONTROL_MATRIX.md)
- [Architecture decisions](../../ARCHITECTURE_DECISIONS.md)
