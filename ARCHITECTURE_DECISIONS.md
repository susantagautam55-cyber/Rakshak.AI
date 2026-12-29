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

## Decision process

Record the chosen option, date, owner, evidence, rejected alternatives and consequences before marking a record accepted. Reopen a decision when its assumptions change. See [ARCHITECTURE.md](ARCHITECTURE.md) and [ROADMAP.md](ROADMAP.md) for the current baseline.
