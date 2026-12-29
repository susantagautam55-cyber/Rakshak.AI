# Architecture decision register

Status: proposed. These records guide Milestone 0; they do not authorize live deployment or real patient data.

## ADR-001: Healthcare database boundaries

Status: accepted as the target architecture on 29 December 2026. Production deployment topology remains staged.

Decision: each bounded data domain owns a separate database, migration history, runtime credentials, access policy, monitoring, backup and restoration procedure. Do not combine identity, person profile, organisation directory, clinical records, blood coordination, appointments, pharmacy, notifications or audit data into one application database.

Use PostgreSQL as the initial candidate for transactional relational domains. Use private object storage for approved files and Kafka for asynchronous event transport; neither replaces a domain database. Evaluate specialised stores only when an actual workload requires them. Do not select different engines merely for variety.

Keep the application as a modular monolith initially if that is simplest to operate. A domain database boundary does not require a separate network service. Do not create a database per page or role.

Local development may use one PostgreSQL server with separate logical databases and separate runtime credentials. This conserves resources but does not provide physical isolation against a shared-server compromise or outage. Before live data is used, identity, clinical records and Emergency Core must have independent physical or equivalently separately administered deployments. Other domain databases may share managed cluster infrastructure only after threat-model review of credentials, network rules, keys, backups and recovery.

Alternatives considered: one healthcare database with schemas and row-level security; a database per user interface or role; immediate microservices with separate database servers for every feature.

Consequences: no cross-database foreign keys, direct cross-domain table writes or application-wide joins. Each domain uses its own API and versioned events. A change and its outbox event are committed in the same owning database transaction; consumers are idempotent and handle partial failure. Cross-domain processes are eventually consistent and require reconciliation. A compromised domain credential must not grant access to another domain database.

Decision owner: project maintainer.
Review evidence before deployment: data classification, threat model, domain ownership, recovery targets, synthetic cross-domain workflow, local resource measurements, hosting cost and independent restore tests.

## ADR-002: Identity provider

Status: proposed, provider not selected.

Recommendation: evaluate an established OpenID Connect provider rather than build a custom identity system. Compare Authentik and ZITADEL, with Keycloak as a baseline. See [IDENTITY_PROVIDER_EVALUATION.md](IDENTITY_PROVIDER_EVALUATION.md).

Alternatives: a managed identity provider or another established self-hosted provider. Do not assume a free tier covers production needs.

Consequences: a provider reduces custom identity work but adds operational, licensing and integration responsibilities. Rakshak retains ownership of application memberships and permissions.

Decision owner: project maintainer.
Evidence required: synthetic proof of concept, license review, recovery exercise, resource measurement and total cost comparison.

## ADR-003: Hosting and data location

Status: open.

Options: self-hosted infrastructure, managed hosting or a hybrid deployment. No provider or country has been selected.

Decision owner: project maintainer with the participating organisation before live use.
Evidence required: partner requirements, applicable legal review, data location, operating cost, backup and restoration exercise, connectivity and staffing requirements.

## ADR-004: First partner workflow

Status: open.

Proposed scope: a synthetic blood-request workflow for the Kushma area, from hospital slip confirmation to coordinator acknowledgment and patient-visible status. No live integration or real patient data is approved.

Decision owner: project maintainer and participating hospital and blood-service representatives.
Evidence required: partner agreement, workflow mapping, responsibility for each step, escalation and downtime procedures, privacy review and acceptance criteria.

## ADR-005: Event infrastructure boundary

Status: open.

Options: shared Kafka infrastructure with separately scoped domains, or independent broker infrastructure for Emergency Core and healthcare.

Decision owner: project maintainer.
Evidence required: isolation requirements, availability targets, operational cost, recovery tests and a documented event contract. Emergency Core dispatch remains outside the healthcare application's authority.

## ADR-006: Central audit event ingestion

Status: proposed design; not approved for live use.

Decision proposal: keep one separately owned audit database for minimal cross-domain security, authorization and access events. Source domains remain authoritative for business history. Each source must write a domain-local audit outbox record in the same transaction as the action being audited; a relay then delivers the event to the audit store using an idempotent consumer. Do not write directly from a request handler to the central audit database as a second transaction.

The proposed audit writers are separate by source domain, insert-only and unable to query audit history. A separate read-only review service has a defined purpose and its own access logging. Runtime roles cannot update or delete events. This is not absolute immutability; production tamper evidence also requires separately administered backups or an immutable archive and privileged-access monitoring.

The audit database is not implemented in this branch. Identity, Blood and Notification now write selected minimal events to append-only source-local audit outboxes in the same transaction as the corresponding action. These outboxes are synthetic groundwork only: Organisation has no source outbox yet, broader reads and denials are not fully covered, and no relay or central consumer exists. Adding a central sink before event and retention review would leave the delivery path incomplete.

Alternatives considered: direct synchronous writes from each service to the audit database; duplicating full business records; relying only on text logs. Direct writes create a cross-database failure window, duplicated records create competing authorities and text logs lack the required ownership and replay model.

Decision owner: project maintainer with the future service operator and participating organisation.
Evidence required: source outbox transactions, event minimisation and schema review, source-specific writer denial tests, duplicate/replay tests, retention and privacy review, read-access controls, backup and integrity verification.

See [Audit event architecture](experiments/healthcare-ecosystem/AUDIT_ARCHITECTURE.md).

## Decision process

Record the chosen option, date, owner, evidence, rejected alternatives and consequences before marking a record accepted. Reopen a decision when its assumptions change. See [ARCHITECTURE.md](ARCHITECTURE.md) and [ROADMAP.md](ROADMAP.md) for the current baseline.
