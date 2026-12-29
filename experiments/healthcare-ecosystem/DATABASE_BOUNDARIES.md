# Database boundaries

Status: accepted target architecture. These are intended ownership boundaries; several databases have not yet been provisioned. This is not approval to use real patient information.

## 1. Boundary rule

Each bounded data domain owns a separate database, migration history, runtime credentials, data-access layer, monitoring, backup and restoration procedure. Boundaries follow data sensitivity and operational responsibility, not the page or user role.

A database boundary is meaningful only when credentials, network paths, encryption keys, administration and recovery controls are separated too. Separate schemas in one database are not a substitute for the accepted domain databases.

The backend may start as a modular monolith. Modules connect only to databases they own or are explicitly authorised to use. Do not give the whole application one credential with access to every database.

## 2. Domain boundaries

| Domain | Database | Owns | Does not own |
| --- | --- | --- | --- |
| Identity | Identity database | Person UUID, external login links, account state, sessions and recovery state | Patient records, contact profile, clinician credentials or organisation memberships |
| Person profile | Profile database | Minimum display/contact profile and communication preferences | Login secrets or clinical records |
| Organisation and directory | Organisation database | Organisations, facilities, provider listings, memberships and professional verification | Login credentials or patient clinical records |
| Clinical records | Clinical database | Approved encounters, notes, observations, allergies, medication statements and clinical document metadata | Authentication or doctor-owned copies of patient data |
| Blood coordination | Blood database | Requests, workflow state, assignments, transition history and blood outbox | Clinical history, inventory, compatibility decisions or slip upload in the first milestone |
| Appointments | Appointment database | Slots, capacity, requests, reservations and lifecycle history | Clinical notes or medication inventory |
| Pharmacy | Pharmacy database | Catalogue, stock ledger, suppliers, orders and fulfilment | Prescribing authority or full patient history |
| Notifications | Notification database | Delivery plans, attempts, receipts, inbox and deduplication | Clinical content or authority to change business workflow state |
| Audit | Audit database | Minimal append-oriented security and access events | Passwords, tokens, clinical payloads or copies of business tables |
| Emergency Core | Emergency Core database | Incident and review workflow records | Healthcare accounts or clinical records |

Approved binary documents, if introduced later, belong in private encrypted object storage with domain-specific buckets/prefixes, keys and access policies. Metadata and authorization references stay in the owning domain database. Kafka transports versioned events and is not authoritative storage.

## 3. One person, separate responsibilities

A person has one permanent opaque person UUID. The identity database owns the UUID and the mapping from a verified identity-provider issuer/subject pair to that person. It does not hold a clinical chart or professional profile.

The profile database holds only necessary contact and display fields. The organisation database holds memberships and professional verification. The clinical database holds patient care information. A clinician who is also a patient uses the same person UUID in each relevant domain; the domains do not duplicate that person into separate doctor and patient accounts.

Professional status does not grant access to all patient records. A clinical operation requires verified identity, an active professional/organisation relationship, an allowed care relationship, a defined purpose and applicable consent. Every domain checks the permissions relevant to its own data. A UUID is a reference, not a credential.

## 4. Cross-database communication

- No cross-database foreign keys or direct cross-domain table writes.
- No unrestricted database links, shared superuser or shared application login.
- No generic endpoint that returns a complete person record by UUID.
- Use narrowly scoped internal APIs for current authorization and directory facts, and versioned events for asynchronous updates.
- Domain changes and their outbox records commit in one local database transaction.
- Consumers are idempotent, record processed event IDs in their own database and handle retries and partial failure.
- Do not use distributed transactions to simulate one shared database.
- Use reconciliation for workflows spanning more than one domain.
- Event payloads carry opaque references and minimum facts. Avoid personal data and clinical content by default.
- A notification receipt is not staff acknowledgment and cannot change a domain workflow.

## 5. Local development and CI

One local PostgreSQL service may host separate logical databases for domains under active development, each with separate runtime and migration credentials. Test fixtures remain fictional. CI uses disposable databases or isolated test services and removes them after use.

This shares a server, administrator, host and storage failure boundary. A shared-server compromise may reach every logical database. Do not call this production-grade physical isolation.

Do not start every future database when working only on blood coordination. Start identity, organisation and blood stores for that flow; start the notification store only when running the synthetic notification workflow or its tests.

## 6. Production isolation gate

Before any real patient or partner data is introduced, identity, clinical records and Emergency Core must use independent physical deployments or equivalent separately administered boundaries. Each other domain remains its own database. A managed cluster may host multiple non-clinical databases only where threat modelling, credentials, network policy, key access, backups and recovery tests justify the residual shared risk.

No production provider, region, data location or cost has been selected.

## 7. Current prototype and required transition

The legacy combined-schema backend and regression suite remain for comparison. The new domain migration sets now create separate identity, organisation, blood and notification databases, with separate runtime role sets and no cross-domain foreign keys for person, facility, organisation or membership references. The optional isolated integration test provisions four databases and exercises the split workflow. The other mapped domains remain to be migrated.

Before live data or partner integration:
1. Configure separate runtime and migration connection URLs for identity, organisation, blood and notification.
2. Create distinct least-privilege login identities in each database and restrict database CONNECT grants at the cluster level.
3. Add the organisation membership and directory APIs needed by additional workflows.
4. The notification store and selected source-local audit outboxes for Identity, Blood and Notification are implemented as synthetic groundwork. Extend those source outboxes before creating a separate audit store and ingestion relay; then add appointments, pharmacy, profile and clinical records as their workflows are designed.
5. Test cross-domain credential denial, membership revocation, identity deactivation, duplicate events, consumer restart and reconciliation.
6. Test independent backup, restore and access revocation for each domain.
7. Record evidence before marking a boundary complete.

Do not copy the current prototype database into a live environment unchanged.

## Related documents
- [Database mapping](DATABASE_MAPPING.md)
- [Data classification](DATA_CLASSIFICATION.md)
- [Database security model](DATABASE_SECURITY_MODEL.md)
- [Audit event architecture](AUDIT_ARCHITECTURE.md)
- [Architecture](../../ARCHITECTURE.md)
- [Architecture decisions](../../ARCHITECTURE_DECISIONS.md)
