# Architecture decision register

Status: proposed. These records guide Milestone 0; they do not authorize live deployment or real patient data.

## ADR-001: Healthcare database boundaries

Status: proposed, decision pending.

Recommendation: start the healthcare modular monolith with one PostgreSQL database, domain-owned schemas, separate migrations and scoped runtime roles. Emergency Core remains separate.

Alternatives: separate physical databases for selected healthcare domains, or separate databases for every domain.

Consequences: a shared database simplifies initial transactions, backup and operation but shares a failure and recovery boundary. Separate databases can improve independent operation and recovery but introduce additional maintenance and partial-failure handling. A separate database per page is not a useful boundary.

Decision owner: project maintainer, with future partner input.
Evidence required: domain ownership, data classification, recovery targets, operating cost and a synthetic cross-domain workflow. Revisit before any partner deployment.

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
