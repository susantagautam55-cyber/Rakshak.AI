# Rakshak roadmap

See the [architecture decision register](ARCHITECTURE_DECISIONS.md) for proposed choices, owners and evidence required before acceptance.

This roadmap separates Rakshak's platform foundations, its independent research experiments and its longer-term connected-care vision. It describes planned work, not implemented services or permission to use real patient information.

The current direction is **foundation first**: establish a shared, secure application platform before adding more disconnected healthcare workflows. The target design is documented in [ARCHITECTURE.md](ARCHITECTURE.md). That document is the detailed technical proposal; this roadmap records the approved development direction and milestone order.

## Current development direction: establish the platform foundation

The next milestone is to align the repository with the proposed architecture, then build the backend, database and identity foundations using synthetic data.

This changes the earlier direction that deferred healthcare accounts and database integration. That restriction no longer applies to the synthetic platform foundation described here. It does **not** authorise real patient data, live provider connections, clinical record storage, emergency dispatch or a live healthcare pilot.

The first platform scope is deliberately limited:

- One maintainable backend organised as domain modules, rather than immediate microservices.
- A separate database for each bounded data domain: identity, person profile, organisation directory, clinical records, blood coordination, appointments, pharmacy, notifications and audit. PostgreSQL is the initial candidate for transactional relational stores; private object storage handles approved files and Kafka handles event transport.
- An established OpenID Connect identity provider, server-side sessions and authorization enforced by the backend.
- Permanent person records separated from login identities, organisation memberships, professional verification and service identities.
- Optional government identity documents kept separate from login and application identifiers.
- Parent and guardian relationships represented independently from scoped permission to act for a dependent.
- Versioned API contracts and durable audit events.
- Kafka retained for asynchronous processing, using a transactional outbox and idempotent consumers as the system is integrated.
- Synthetic test accounts and fictional records until the required reviews and partner arrangements are in place.

The first persistent workflow will use the blood-coordination database and only the minimum fields needed for that workflow. Identity, organisation, blood and notification remain separately owned domains; a shared local PostgreSQL service may host separate logical databases during development. The clinical records database is a separate, gated domain and must not be created or populated until a specific use case, responsible organisation, applicable requirements, retention rules and access controls have been reviewed. Document uploads remain out of scope for the first workflow.

## Platform implementation sequence

### Milestone 0 — Architecture and repository alignment

- Review [ARCHITECTURE.md](ARCHITECTURE.md) and resolve the remaining system-boundary and workflow questions.
- Align the README, roadmap, healthcare documentation and Emergency Core documentation with one consistent description of current and target state.
- Confirm the first synthetic use case, domain ownership, person and organisation model, data categories and first permission rules in [ACCESS_CONTROL_MATRIX.md](ACCESS_CONTROL_MATRIX.md).
- Review the proposed [Person identity and guardian model](experiments/healthcare-ecosystem/PERSON_IDENTITY_AND_GUARDIAN_MODEL.md), including optional document evidence, dependent access boundaries and open policy decisions.
- Convert the access-control matrix into a list of required allow and deny API tests, including cross-user and cross-organisation checks.
- Review the identity-provider candidates, license boundaries, maintenance requirements and resource notes in [IDENTITY_PROVIDER_EVALUATION.md](IDENTITY_PROVIDER_EVALUATION.md). Do not select a provider until a synthetic proof of concept passes.
- Apply the accepted domain-to-database map in [DATABASE_MAPPING.md](experiments/healthcare-ecosystem/DATABASE_MAPPING.md). Confirm each domain owner, data classification, API boundary, runtime identity, migration owner, backup and recovery requirements.
- Define which high-sensitivity domains require separate physical deployments before any live data is introduced. Keep local development lightweight with separate logical databases on one local PostgreSQL service where necessary.
- Keep the legacy combined synthetic migration chain only for regression tests. Separate migration histories now exist for identity, organisation, blood and notification; extend the database split to person profile, audit and remaining domains as those services are implemented.
- Identify duplicate or disconnected preview stores. Decide which are retained as workflow references, redesigned for the backend or retired; do not silently treat them as authoritative.
- Keep existing feature pull requests separate until their changes are reviewed against the agreed architecture.
- Record unresolved decisions, the person or organisation responsible for resolving them, and the evidence needed to close them.

**Exit criteria:** an agreed architecture baseline and consistent repository documentation; a reviewed first access-control matrix; an identity-provider evaluation with no premature vendor selection; and a clear record of remaining deployment choices. No real accounts, patient data or live service integration are enabled by completing this milestone. No new feature expansion is required to complete it.

### Current implementation checkpoint

The foundation branch now includes separate PostgreSQL migration histories and runtime connection pools for identity, organisation, blood and notification. Identity, organisation, blood and notification each have a separate logical database. The blood database has separate patient, coordinator, hospital and outbox-publisher logins, distinct permission groups, row-level policies and database-level CONNECT restrictions. Notification has separate worker and recipient logins: the worker records idempotent plans and delivery outcomes, while recipient row-level security limits the in-app inbox to the authenticated person's transaction context. Identity, Blood and Notification also write selected audit events to source-local outboxes in the same source transaction. The central audit database, relay, reader and retention policy are not implemented. Blood requests, transitions and their outbox entry are committed within the blood database; directory validation and display-name hydration use the organisation database. The legacy combined-schema migration chain remains for synthetic regression tests only. The four-database integration test uses disposable synthetic data; it is not a production deployment.

The identity foundation includes a provider-neutral resolver, a trusted route-context builder and an authenticated route-composition adapter. It maps a verified issuer and subject to a local person record, checks local person and login-link status, loads active memberships and revalidates selected staff membership before protected operations. A database-backed authorizer checks organisation and facility scope, role, status and validity.

The separate database security bootstrap defines non-login permission roles, column-level grants, row-level security and fixed-purpose outbox functions. The role set is not a set of runtime login credentials. The outbox function owner is the only role in that set with BYPASSRLS and must never be granted to an application login.

Unit tests and isolated PostgreSQL integration tests cover synthetic workflow, identity, membership, notification recipient isolation and database-policy cases. Check the latest pull-request commit for CI status; results from an earlier head must not be treated as verification of later changes. These are automated synthetic checks, not real-world or clinical validation.

The protected route factories and authenticated route adapter remain unmounted. No identity provider, real session verifier, login/logout flow, browser cookie-setting, CSRF middleware or account-recovery process is connected to the public server. The public server remains limited to public content and fictional previews. Healthcare outbox publication and notification consumption are not wired into a running healthcare service. No provider delivery, live notification or emergency dispatch is enabled.

These additions are partial implementation progress toward Milestones 1–3. They do not satisfy the milestone exit criteria or authorize real accounts, patient data, partner integration or live service use.

### Milestone 1 — Backend and database foundation

- Create a dedicated application backend; do not turn the accident-analysis demo API into the healthcare backend by accident.
- Add configuration handling, health checks, structured logging, migrations and versioned API contracts.
- Use one lightweight local PostgreSQL service with separate logical databases for the active domains; CI uses disposable databases. The identity, organisation, blood and notification migration sets and repository adapters are implemented for synthetic tests.
- Apply the runtime-login provisioning script and set passwords out of band. Keep migration identities separate and do not reuse login names across PostgreSQL domains or blood workloads.
- Migrate person profile and the central audit store separately when their domain implementations and event/retention policies are ready.
- Add an outbox table and a versioned event envelope.
- Test migrations, transaction rollback, validation and denied-by-default API behaviour.

**Exit criteria:** a synthetic application record can be created and retrieved through the API, committed to PostgreSQL and accompanied by an outbox event. The browser never connects directly to the database.

### Milestone 2 — Identity and organisation access

- Select and configure an OpenID Connect provider after evaluating maintenance, hosting, recovery, MFA, accessibility and operating costs.
- Implement server-side sessions, logout, expiry and revocation.
- Model permanent person records, external login identities, organisations, memberships and service identities separately.
- Keep optional government identity-document evidence separate from authentication and staff permissions.
- Design relationship and scoped guardian-authorization records before enabling any dependent workflow.
- Add server-side permissions with resource and organisation scoping.
- Create fictional test accounts for patient, coordinator, hospital staff and platform operator roles.
- Test cross-user and cross-organisation access denial, suspended membership, revoked sessions and privileged actions.
- Add deny tests for unverified family relationships, expired or revoked guardian authorization and access outside an approved dependent scope.

**Exit criteria:** every protected API route has automated allowed and denied authorization tests. A frontend role flag cannot grant access.

### Milestone 3 — One complete healthcare workflow

The first integrated healthcare workflow is the blood-request coordination path, initially using synthetic data and the agreed minimal fields.

- Connect patient intake and the coordinator workspace to one blood-coordination API and its own authoritative database. Keep identity and organisation lookups behind their owning APIs.
- Implement request creation, organisation routing, ownership, acknowledgment, handover, cancellation and history.
- Make state visible across separate browser sessions and devices through authenticated server reads.
- Keep the hospital-slip photo upload out of the first implementation.
- Preserve an explicit manual fallback and handle lost or delayed network responses without showing false success.

**Exit criteria:** one synthetic patient account can submit a request and a separately authenticated coordinator account can review and update that same durable request. The history can be inspected independently. No real messages are sent.

### Milestone 4 — Reliable asynchronous processing

- Connect the transactional outbox publisher to Kafka.
- Add idempotent consumers, bounded retries, quarantine/dead-letter handling and replay controls.
- Test publisher restart, consumer restart, duplicate delivery, lost acknowledgments and broker/database outages.
- Add queue-age, consumer-lag and failed-work monitoring.
- Design notification adapters, but keep real delivery disabled until the partner approves recipients, channels, consent and operating procedures.

**Exit criteria:** failures and duplicate events do not create contradictory workflow state or false acknowledgment. The system exposes work that needs operator attention.

### Milestone 5 — Expand healthcare domains

- Add appointments as a separate domain database with atomic capacity reservation and concurrency tests inside that database.
- Add verified provider and facility directory management.
- Add pharmacy workflows only with a defined licensed-provider relationship and agreed scope.
- Add clinician workflows only with a specific purpose, patient relationship, consent and access policy.
- Retire or clearly label duplicate preview stores after migration and comparison tests.

**Exit criteria:** each implemented domain has one authoritative service and data store, documented API contracts, access rules and lifecycle tests.

### Milestone 6 — Independent readiness review

- Complete the threat model and the selected OWASP ASVS verification scope.
- Review applicable privacy, jurisdictional, partner and institutional requirements.
- Test low-connectivity behaviour, backup restoration, account revocation, incident response and service shutdown.
- Confirm operational ownership, support responsibilities and approved manual fallback.
- Obtain the approvals required from the organisations responsible for the service before any limited supervised pilot.

**Exit criteria:** readiness is supported by documented evidence and approval from the responsible organisations. Passing CI or a developer decision alone is not sufficient.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the detailed technical design, open decisions and acceptance tests.

## Separate Emergency Core track

Emergency Core remains a distinct technical and safety boundary. Its deterministic event lifecycle and Kafka architecture are important to Rakshak, but the current implementation is a synthetic experiment, not a live emergency service.

The existing experiment includes a Kafka worker, synthetic topics, PostgreSQL incident-history and review-queue components, and optional consumers. These pieces have useful tests, but they are not yet a production-ready integrated emergency platform.

Outstanding work includes faculty-supervised review of the producer/worker/consumer lifecycle, independent failure injection, restart and redelivery behaviour, partial publication, concurrency, durable idempotency, broker/database recovery, operational monitoring and access control.

- Keep Emergency Core data and permissions separate from healthcare domain data.
- Healthcare activity must not directly create, approve or trigger an emergency dispatch action.
- A dispatch-like event remains a review proposal, not an instruction to contact emergency services.
- Do not connect the synthetic broker or database to real sensors, hospitals, responders or dispatch operations.
- Keep Kafka from the beginning of the design, but do not claim exactly-once end-to-end processing. Consumers must handle duplicates and conflicting event IDs.

See the [Emergency Core README](experiments/emergency-core/README.md), [storage notes](experiments/emergency-core/storage/README.md), [Phase 1 handoff](experiments/emergency-core/PHASE_1_HANDOFF.md) and [safety contract](SAFETY_CONTRACT.md).

## Separate vehicle-impact research track

The current accident-detection work is a non-production vehicle-motion simulation and evaluation harness. It accepts only explicitly simulated snapshots and generated synthetic sequences. It is not a validated crash detector and does not contact anyone.

Real-world data collection and physical sensor testing remain paused pending university engagement, faculty adviser guidance and the required ethics, privacy and safety review.

### Before approved research guidance

- Keep scenarios deterministic, labelled and explicitly synthetic.
- Keep the evaluation reproducible and document limitations.
- Review dataset licence, modality, sampling, labels and suitability before importing any external dataset.
- Do not add physical sensor capture, GPS, participant records, live notification or dispatch to the current experiment.
- Preserve the executable [safety contract](SAFETY_CONTRACT.md) and human-review boundary.

### After adviser engagement

- Select a suitable dataset only after its reuse terms, labels and sensor modality are reviewed.
- Build a dataset-specific adapter and replay harness with group-wise separation to prevent participant or trip leakage.
- Establish a deterministic baseline before considering an optional machine-learning comparison.
- Freeze evaluation metrics, data splits and acceptance criteria before examining held-out results.
- Report false alarms, recall on staged positives, review workload, failures, latency and cost with appropriate uncertainty.
- Keep external AI advisory only. It must not suppress a candidate for human review or control dispatch.

If research involves people or identifiable participant data, obtain the institution's required ethics or human-participant determination and approvals before recruitment or collection. An IRB review is required only where the relevant institution or jurisdiction requires it; it is not a universal substitute for local legal and privacy obligations. Document consent, minimisation, access, retention and deletion before approved collection.

See the [research brief](RESEARCH_BRIEF.md), [data-collection protocol](DATA_COLLECTION_PROTOCOL.md), [research handoff](RESEARCH_HANDOFF_CHECKLIST.md) and [pilot exit criteria](PILOT_EXIT_CRITERIA.md).

## Longer-term connected-care vision

Rakshak's broader direction includes connecting patients with clinicians, medicine providers, hospitals, blood services and accountable emergency-support organisations.

Potential future areas include:

- Patient-authorised access to health information and clinician workflows.
- Blood donation and request coordination with authorised organisations.
- Appointment coordination with participating healthcare facilities.
- Medicine catalogue and fulfilment workflows with verified, licensed providers.
- Ambulance or emergency-support coordination with accountable partners.
- Resilient communication for low-connectivity settings where it can be lawfully and technically validated.
- Interoperability with partner systems using the standard and version those partners actually require.

These are product areas to assess, not claims that the services exist. Do not build a broad medical-record platform, live provider matching, ambulance dispatch, radio messaging or clinical decision automation simply because they appear in the long-term vision. Each requires a concrete use case, responsible partner, data minimisation, permission model, retention policy, safety review and operational plan.

## Shared rules and gates

These rules apply across the project:

1. Use synthetic data for development and CI until the responsible reviews and approvals are complete.
2. Keep authentication, organisation membership, professional verification, patient consent and resource authorization as distinct concepts.
3. Enforce access on the server for every protected operation. A page, role label or hidden button is not a security boundary.
4. Keep Emergency Core isolated from healthcare actions and preserve human review.
5. Treat Kafka delivery as at least once. Use durable idempotency and explicit recovery; do not claim end-to-end exactly-once processing.
6. Separate notification planning, provider delivery, delivery receipts and human acknowledgment.
7. Do not show success until a durable server-side operation has been confirmed.
8. Do not claim clinical validation, regulatory compliance, security certification or operational readiness from synthetic tests.
9. Determine applicable Nepalese, institutional and other jurisdictional requirements from the actual operator, data flows and research setting. Do not assume one country's framework automatically governs every use.
10. Use [PILOT_EXIT_CRITERIA.md](PILOT_EXIT_CRITERIA.md) and [SAFETY_CONTRACT.md](SAFETY_CONTRACT.md) as existing guardrails, updating them only through reviewed changes.

No milestone in this roadmap authorises a real patient or staff data pilot by itself. Live use requires documented approval from the responsible partner organisations and completion of applicable legal, privacy, safety, security and operational gates.
