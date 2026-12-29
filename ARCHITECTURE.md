# Rakshak system architecture

See the [architecture decision register](ARCHITECTURE_DECISIONS.md) for proposed choices, owners and evidence required before acceptance.

Status: proposed target architecture for review. This document is a design proposal, not an implementation, safety case, compliance claim or approval to use real patient information. The current application remains a synthetic, non-production project.

Last reviewed: 28 December 2026.

## 1. Purpose and design direction

Rakshak is intended to connect people with healthcare and emergency-support organisations, with an initial focus on practical coordination in places where connectivity and institutional resources may be limited. The project has explored vehicle-impact review, Emergency Core event handling and healthcare workflows. Those experiments are not yet one integrated service.

The next engineering milestone should establish a shared application foundation before more user-facing workflows are added. The target is a secure, maintainable system that can be extended gradually without pretending that a prototype is ready for clinical or emergency use.

The central recommendation is:

- Build one backend as a modular monolith first.
- Use a domain-owned database for each bounded data domain. Identity, person profile, organisation directory, clinical records, blood coordination, appointments, pharmacy, notifications and audit data must not share one application database. Use PostgreSQL for transactional relational domains where it fits; use private object storage for files and Kafka for events. Emergency Core retains its own isolated data boundary.
- Keep Kafka for asynchronous work after a database transaction. Healthcare and Emergency Core use distinct topic namespaces and service identities; the exact broker deployment remains an operational decision.
- Use an established OpenID Connect identity provider instead of writing a new authentication server.
- Enforce permissions on the server for every protected operation.
- Keep Emergency Core isolated from healthcare workflows and preserve human review. Healthcare activity must never directly create an emergency dispatch action.
- Complete one end-to-end workflow, initially blood-request coordination, before expanding every portal.
- Use synthetic data until the required partner, privacy, security, operational and institutional reviews have been completed.

This is intentionally not a microservices-first design. The application may begin as a modular monolith, but persistence boundaries are separate from day one: each bounded domain owns its database, migrations, runtime credentials and data access layer. Separate databases do not require a separate network service for every domain. Local development may use one PostgreSQL service with several logical databases to conserve resources; this is logical separation, not physical isolation. Production must strengthen isolation for identity, clinical and Emergency Core data.

## 2. Current repository baseline

The following describes the repository at the time this proposal was prepared. It is important to distinguish implemented experiments from the target architecture.

| Area | Current state | Architectural consequence |
| --- | --- | --- |
| Public website | Static site published through GitHub Pages | It is a public concept site, not a protected application or API host. |
| Healthcare portal | Browser-based previews and synthetic modules | It does not have a canonical server-side source of truth. |
| Patient blood intake | PR #129 proposes tab-scoped browser session storage; that PR remains open and unmerged | The proposed flow is not durable, cross-tab or cross-device, and it does not prove request ownership. |
| Appointment previews | More than one preview/service path exists; PR #129 proposes a tab-scoped workflow and remains unmerged | These paths are not authoritative server-backed appointment stores. |
| Healthcare identity | No canonical authentication or authorization service | Synthetic role labels and recipient IDs are not proof of identity. |
| Healthcare persistence | Synthetic domain-specific migration and service foundations now exist for identity, organisation, blood coordination and notification; selected source-local audit outboxes are also implemented | No production databases, deployed runtime credentials, central audit relay or authenticated routes are configured; person profile, appointments, clinical records and pharmacy remain unimplemented. |
| Notification planning | Local simulated plans and tracking | No real staff member is contacted; a planned or delivered message is not an acknowledgment. |
| Emergency Core | Separate Kafka experiment with PostgreSQL storage components | The worker, storage adapters and consumers are not yet one production-ready system. |
| Accident analysis API | Local Node/Express simulation backend | It has no healthcare authentication or authorization and must not simply become the healthcare API. |
| Legacy healthcare demo | Older Express and SQLite application | It is a frozen reference, not the target system. |

The existing unit and CI tests are useful evidence that specific synthetic code paths behave as expected. They do not prove that identity, privacy, concurrency, integration, failure recovery or real-world safety requirements have been met.

The earlier combined-schema PostgreSQL migrations remain in the repository only for synthetic regression tests. Separate migration histories and runtime connection pools now exist for identity, organisation, blood coordination and notification. Blood patient, coordinator, hospital and outbox workloads use separate login identities with their own permission groups. Notification has separate recipient and worker logins, with row-level recipient scoping and column-limited worker writes. Identity, Blood and Notification also have append-only source-local audit outboxes for selected events; there is no central audit database or relay yet. The integration tests create disposable databases and check cross-database CONNECT and workload boundaries. The runtime login provisioning SQL has not been applied to a production server; no production databases, passwords, identity provider or protected routes are deployed.

### Repository alignment

The foundation-first direction is now reflected in ROADMAP.md on this proposal branch. The roadmap makes synthetic backend, database and identity foundations the next platform priority while keeping real patient data, clinical records, live integrations and pilot use behind separate approval gates.

The remaining documents provide useful inputs and guardrails:

- experiments/healthcare-ecosystem/DATABASE_MAPPING.md describes candidate healthcare entities and domain ownership. It remains design-only and must follow the schema and isolation boundaries in this document.
- experiments/healthcare-ecosystem/NOTIFICATION_ADAPTER_DESIGN.md describes consent, idempotency, callback and manual-fallback requirements that remain relevant.
- experiments/emergency-core/README.md and experiments/emergency-core/storage/README.md describe limitations in the current Kafka and PostgreSQL experiments. Those limitations remain open until separately tested and reviewed.
- SECURITY.md and SAFETY_CONTRACT.md remain project guardrails. This proposal does not weaken or replace them.

## 3. Target system overview

The public concept site and the authenticated application should be separate deployments. The browser talks only to the application API. The browser must never connect directly to PostgreSQL or Kafka.

~~~mermaid
flowchart TB
  People[Patients and authorised staff] --> Browser[Browser application]
  Public[Public information site] --> Static[Static website hosting]
  Browser -->|HTTPS| Edge[Reverse proxy and TLS]
  Edge --> API[Backend API modular monolith]
  API <-->|OIDC and server-side session| Identity[Identity service]
  Identity --> IdentityDB[(Identity database)]
  API --> Profile[Person profile module]
  Profile --> ProfileDB[(Profile database)]
  API --> Org[Organisation and directory module]
  Org --> OrgDB[(Organisation database)]
  API --> Blood[Blood coordination module]
  Blood --> BloodDB[(Blood database)]
  BloodDB -->|Same-domain transaction| BloodOutbox[(Blood outbox)]
  API --> Appointment[Appointment module]
  Appointment --> AppointmentDB[(Appointment database)]
  API --> Clinical[Clinical module - gated future scope]
  Clinical --> ClinicalDB[(Clinical records database)]
  API --> Pharmacy[Pharmacy module - gated future scope]
  Pharmacy --> PharmacyDB[(Pharmacy database)]
  BloodOutbox --> Publisher[Outbox publisher]
  Publisher --> Kafka[(Healthcare Kafka namespace)]
  Kafka --> Workers[Domain workers]
  Workers --> NotificationDB[(Notification database)]
  Workers --> Adapters[Approved integration adapters]
  Adapters --> Notify[SMS / push / voice providers]
  API --> Audit[(Separate audit store)]
  Clinical --> Objects[(Private encrypted object storage)]
  Emergency[Emergency Core boundary] --> EDB[(Isolated Emergency Core database)]
  Emergency --> EKafka[(Restricted Emergency Core topics)]
~~~

The diagram shows logical ownership, not the number of servers required for local development. Every domain database has its own name, owner, migration set and runtime credentials. The application and workers connect only to databases they are authorised to use. The browser never connects directly to a database or broker. Each domain commits its business change and outbox record in one local transaction; cross-domain work uses APIs or asynchronous events and must handle partial failure. Emergency Core remains separate.

### 3.1 Browser and frontend

- Keep the user interface browser-independent. Support modern standards-based browsers rather than embedding Chromium inside the product.
- Do not create an Electron or embedded-browser application unless a later operational requirement justifies a desktop application.
- A Progressive Web App may be considered for an installable shell and limited offline public content. It is not permission to cache patient records or staff queues in a browser.
- Keep public informational pages separate from authenticated patient and staff application routes.
- Treat every value sent by the browser as untrusted, including hidden form fields, role labels, record IDs and status values.
- The frontend may hide actions that a user cannot perform for usability, but the server must enforce the actual permission.
- Never place service credentials, database credentials, private API keys or privileged tokens in frontend code.

GitHub Pages can continue hosting public static content. It must not be treated as the trusted host for a private backend, protected health records or secrets.

### 3.2 Backend application

Start with a Node.js LTS backend organised as a modular monolith. The existing repository uses Node.js and Express, so a dedicated backend can reuse familiar technologies after a focused security and dependency review. The local accident-analysis server is not automatically the healthcare API.

Suggested domain modules:

- Identity integration and account lifecycle.
- Organisation directory and staff membership.
- Patient profile references and consent.
- Provider and facility directory.
- Blood-request coordination.
- Appointment coordination.
- Pharmacy catalogue and, only after partner review, refill workflows.
- Clinical review workflows, only within an approved use case.
- Notification planning and delivery adapters.
- Audit and operational administration.
- Emergency Core integration boundary, disabled by default. If an approved future use case requires sharing an event, use a versioned, minimal one-way contract through a separately controlled gateway. Healthcare receives no Emergency Core database credentials, no access to its internal topics and no ability to dispatch or modify an incident.

Each module owns its validation, commands, queries, permissions and data access. Modules communicate through documented application interfaces and versioned domain events, not by modifying another module's tables directly.

Do not split these modules into separate network services just because they have separate pages or user roles. A later split requires a written reason, owner, deployment plan, failure model and data contract.

## 4. Identity, authentication and authorization

Authentication answers who signed in. Authorization answers what that identity may do to a particular resource. Identity proofing answers how an organisation has verified that a person is who they claim to be. These are different controls and must not be confused.

### 4.1 Identity provider and application sessions

- Use an established OpenID Connect provider. Prefer a self-hostable or otherwise replaceable implementation if open-source ownership and deployment control are important.
- Do not write a custom OAuth or OpenID Connect server.
- Use the OpenID Connect Authorization Code flow with PKCE. The backend should use a maintained OIDC client library and provider discovery metadata; do not write token validation or cryptography yourself. Validate the issuer, audience, signature, expiry, state, nonce, redirect URI and PKCE exchange. Allow-list exact redirect URIs rather than using wildcards.
- Prefer a backend-for-frontend session pattern: the backend handles the identity exchange and the browser receives only an opaque, host-only session cookie. Rotate the application session identifier after sign-in and privilege changes.
- Cookies must be Secure, HttpOnly and appropriately SameSite. State-changing cookie-authenticated requests need CSRF protection.
- Do not store session identifiers, refresh tokens or long-lived access tokens in localStorage or sessionStorage.
- Support session expiry, revocation, logout, account disablement and credential recovery. A disabled account or suspended organisation membership must lose protected access on the next request even if the identity provider has not yet ended every browser session.
- Require stronger authentication, such as multi-factor authentication, for staff and administrators with access to sensitive queues or account management.
- Keep identity provider credentials and signing keys outside source control. Define key rotation and incident response before a live deployment. If the provider is unavailable or token/session validation fails, protected API access fails closed; there is no fallback role switch or client-side authentication mode.

The exact identity provider is deliberately undecided. Compare operational cost, supported standards, account recovery, MFA, backups, accessibility, data location, maintenance burden and hardware requirements before selection. Open-source software has no licence fee in some cases, but hosting, maintenance and security response still cost time and money.

The current candidate comparison and synthetic proof-of-concept checks are recorded in [IDENTITY_PROVIDER_EVALUATION.md](IDENTITY_PROVIDER_EVALUATION.md). It is an evaluation only; no provider is selected.

### 4.2 Person, organisation and membership model

A person is an individual represented by a permanent Rakshak person UUID.
That identifier is generated by the application and is independent of a
login account, government document, phone number, email address, date of
birth or another person's identifier. A person may use patient features and
hold several organisation memberships without receiving duplicate person
records.

Keep these concepts separate:

- Person record: the stable internal reference to one individual.
- Login identity: an external identity-provider issuer and subject mapped to a person after a verified sign-in.
- Organisation: a hospital, blood service, pharmacy or other approved provider.
- Membership: the relationship between a person and an organisation, including its status and granted permissions.
- Government identity document: optional evidence associated with a person; it is not a primary key, login credential or proof of staff permission.
- Local access state: the person record can be active or suspended; an individual external login link can be active or revoked. A suspended person cannot resolve through any linked sign-in, while revoking one link does not disable the person's other active links.
- Professional credential: a separately verified claim or registration relevant to a professional role.
- Person relationship: a recorded connection between two people, such as parent and child. The relationship alone grants no access.
- Guardian authorization: a separately reviewed, scoped and revocable permission for a guardian to take specified actions for a dependent.
- Service identity: a non-human identity used by a backend worker or integration.

A child receives their own person UUID even if they do not yet have a
government document or login account. One dependent may have multiple
guardians, and one guardian may be associated with multiple dependants.
A family link does not grant access to all of a child's records. Any approved
dependent workflow must check the guardian's exact authorization, scope,
status and effective period on every protected request.

When a dependent becomes eligible to manage an account, link their own
verified login identity to the existing person record; do not create a new
person record. Age, consent and safeguarding requirements depend on the
jurisdiction and service. Do not hard-code 18 as a universal legal threshold.

A successful login does not make someone a doctor, pharmacist, hospital
employee or blood-service coordinator. Organisation membership and
professional status must be reviewed and verified through a documented
process before privileged access is granted. Do not collect national identity
documents or professional documents unless a specific approved need, lawful
basis, handling process, verification method and retention rule have been
established.

See [Person identity and guardian model](experiments/healthcare-ecosystem/PERSON_IDENTITY_AND_GUARDIAN_MODEL.md)
for the detailed healthcare proposal.

### 4.3 Authorization model

Use role-based permissions combined with resource relationships and contextual checks. A role alone is not enough.

The initial actor and operation rules are recorded in [ACCESS_CONTROL_MATRIX.md](ACCESS_CONTROL_MATRIX.md). Treat that matrix as the testable starting policy for the first synthetic backend. It is subordinate to partner-approved workflows and must be updated whenever an API, resource, actor or data category is added.

Examples:

| Actor | Allowed scope example | Must not imply |
| --- | --- | --- |
| Patient | Create and view their own requests; manage their own consent | Access to another patient's requests |
| Blood coordinator | View and update blood requests assigned to their approved organisation | Access to every patient's health record |
| Hospital coordinator | Manage appointments for their hospital | Authority to act for another hospital |
| Clinician | View only the records and queues authorised for their clinical relationship and purpose | Unrestricted access because the account is a clinician |
| Pharmacy staff | Manage approved pharmacy catalogue and authorised refill workflow | Prescribing authority or access to unrelated medical history |
| Organisation administrator | Manage memberships and settings for their own organisation | Platform-wide access |
| Platform operator | Limited operational administration under explicit, audited permissions | Automatic access to clinical content |
| Background worker | Perform only its documented service task | Human login or broad database access |

Required rules:

1. Deny by default.
2. Check authorization on every API request and every resource access.
3. Scope organisation-owned records to the active, verified organisation membership.
4. Check patient ownership and consent independently from staff membership.
5. Validate the permitted action and permitted fields, not only the record ID.
6. Treat role changes, membership suspension and consent revocation as security-sensitive events.
7. Do not trust a user ID, organisation ID, role or permission supplied in a request body.
8. Keep service accounts separate from human accounts and grant each the minimum permissions required.

Patient consent is not a replacement for staff authorization, and staff authorization is not a replacement for patient consent. Both may be required. Any exceptional or emergency access path must be a separately approved feature with a defined purpose, reason, time limit, audit trail and review process. Do not add a generic "break glass" control without that design.

## 5. Data and persistence architecture

### 5.1 Domain-owned databases and polyglot persistence

The target architecture uses a separate database for each bounded data domain. A database boundary follows the records, responsible owner, sensitivity, access pattern and recovery requirement—not the page or role that displays the data. A person may appear in several domains through an opaque person UUID, but those domains do not share a database or unrestricted credentials.

| Database / store | Owns | Must not become |
| --- | --- | --- |
| Identity | Person UUID, external identity links, account state, sessions and recovery metadata | Patient chart, clinician credential store, profile/contact store or organisation membership store |
| Person profile | Minimum display profile, contact channels and communication preferences | Authentication secrets or clinical history |
| Organisation and directory | Organisations, facilities, provider listings, staff memberships and professional verification | Login credentials or patient medical records |
| Clinical records | Approved encounters, observations, allergies, medication statements and clinician-authored notes | Shared profile database or a store every staff role can query |
| Blood coordination | Requests, organisation references, assignments, transitions, history and blood outbox | Clinical history, inventory, compatibility decisions or proof of blood availability |
| Appointments | Slots, capacity, requests, reservations and lifecycle | Clinical notes or pharmacy orders |
| Pharmacy | Catalogue, stock ledger, supplier references, orders and fulfilment state | Prescribing system or unrestricted patient history |
| Notifications | Recipient references, delivery attempts, receipts, inbox state and deduplication | Diagnoses, clinical notes or document contents |
| Audit | Minimal append-oriented security and access events | A second copy of business records or a place for secrets |
| Emergency Core | Its own incident and review data | Healthcare data or a store accessible to healthcare roles |
| Private object storage | Approved encrypted binary files, when a later workflow requires them | Public file hosting or a substitute for database authorization |
| Event infrastructure | Versioned event transport through Kafka | Authoritative business-state storage |

PostgreSQL is the initial candidate for transactional relational databases such as identity, organisation, blood coordination, appointments, pharmacy and clinical records. Separate databases may use the same engine while remaining independent permission and recovery boundaries. This is deliberate: using a different engine for every feature would add operational burden without automatically improving security. Select another database technology only where workload and measured requirements justify it. Private object storage is appropriate for binary files; Kafka is event transport, not a database. A time-series store for future sensor telemetry or an analytics store may be evaluated when those workloads exist. Neither is needed for the first healthcare workflow.

The identity database is separate from the clinical records database and the organisation database. It owns the internal person UUID and mapping from a verified identity-provider issuer and subject to that UUID. It does not own medical data, professional credentials, organisation memberships or general contact information. The profile database owns minimum personal display and contact information. The organisation database owns clinician professional status and organisation relationships. The clinical database owns patient care records.

A clinician who also uses patient features has one person UUID. Clinician status comes from verified professional information and an active organisation membership. Access to a patient's clinical record additionally requires the defined care relationship, permitted purpose and applicable consent. Being a clinician, knowing a person's UUID or having an account does not grant access. Do not create doctor-owned copies of patient records.

A domain database must have its own migration history, application login identity, least-privilege runtime role, backup and restoration procedure, monitoring and named owner. Migration and administrative credentials must be separate from runtime credentials. Table owners, cluster administrators and superusers must not be used by application code.

### 5.2 Local development and production isolation

Local and CI environments must reflect the domain boundaries without requiring a large machine to run many database servers. A developer may run one local PostgreSQL service containing separately named logical databases, with separate login credentials and role grants for identity, organisation, blood and other domains under active development. Each database has its own migrations and tests. CI creates disposable databases or isolated services and removes them after testing.

This local arrangement is not physical isolation. A compromise of the shared PostgreSQL server, administrator account, host or storage may expose every logical database on it. Do not describe local logical databases as independent physical security boundaries.

Before real patient or partner data is introduced, production must use independent database deployments or equivalent separately administered boundaries for at least identity, clinical records and Emergency Core. Blood, appointments, pharmacy, notifications and organisation data must each remain separate databases. Whether some non-clinical databases share managed cluster infrastructure is a hosting decision that must preserve separate credentials, network policy, key access, backup and recovery boundaries; the threat model must justify the shared infrastructure.

Do not connect every module directly to every database. Identity validation belongs to the identity boundary; membership and organisation checks belong to the organisation boundary. Domain services receive a trusted server-side principal and request only the narrow cross-domain facts required for an operation. Never trust person IDs, organisation IDs, roles or permissions supplied by the browser.

### 5.3 Cross-domain consistency and event ownership

There are no cross-database foreign keys, direct cross-domain table writes or application-wide database joins. Each domain owns its identifiers and authoritative records. Other domains store only opaque references and minimum snapshots required for their workflow. A reference does not grant access to the referenced record.

A transaction stays inside one owning domain database. When a business change must publish an event, write that domain's outbox row in the same transaction as the business change. A publisher sends committed events to the appropriate Kafka namespace. A consumer validates the event, deduplicates it and commits its own result to its own database. Use stable event IDs, aggregate versions and bounded retries. Design reconciliation for partial failure; do not rely on distributed transactions across domain databases.

A notification worker consumes an eligible minimal event and writes delivery state to the notification database. A delivery receipt does not prove that a person read or accepted the request. A domain workflow changes state only through its own authorised command. Avoid names, phone numbers, diagnoses, free-text notes, slip images and clinical documents in event payloads unless an approved contract proves a field is required.

### 5.4 Emergency Core boundary

Emergency Core remains separately owned. Healthcare runtime roles have no Emergency Core database credentials or grants. Emergency Core has its own service identities and restricted Kafka namespace or topic permissions. Any future one-way exchange requires a versioned minimal contract through a separately controlled gateway. Healthcare events must never create, approve or execute dispatch actions.

### 5.5 Record lifecycle and audit history

For important workflows, store the current state and a durable history of permitted transitions. Do not rely on browser memory or an editable text field as the audit record.

An audit event should capture only what is necessary to explain an action, such as:

- Event identifier and UTC timestamp.
- Actor or service identity.
- Organisation context, where applicable.
- Action and affected resource reference.
- Outcome, such as allowed or denied.
- Reason code or approved justification, where required.
- Correlation identifier for tracing the request.

Do not copy passwords, session tokens, access tokens, full medical notes, document contents or unnecessary personal information into logs. Restrict audit read access. Make application audit records append-only for normal application roles; define retention, export, tamper detection, backup and review procedures before relying on them for accountability.

### 5.6 Data minimisation and document storage

The first integrated workflow should collect the minimum fields needed to coordinate a request. Do not start by creating a broad electronic medical record.

Do not add hospital-slip photo uploads in the first backend milestone. If a later approved workflow genuinely requires documents, use a private object store with opaque object keys, encryption, strict per-record authorization, short-lived download links, file size and type validation, malware scanning or quarantine, access logging, retention and deletion controls. Store document metadata and access policy in PostgreSQL; do not make files public or place them in notification messages.

Define data categories, purposes, retention periods, deletion rules, backup retention and export procedures before any real patient data is accepted.

## 6. API and workflow boundaries

Expose a versioned HTTPS API, initially REST with an OpenAPI description. Use explicit request and response schemas, consistent error responses, pagination, UTC timestamps and documented state transitions.

- Begin with /api/v1.
- Validate all request bodies, path parameters, query filters and headers at the server boundary.
- Reject unknown fields on security-sensitive commands.
- Return only fields the caller is allowed to see.
- Use database transactions for changes that must be atomic.
- Use idempotency keys for retryable create or command requests.
- Do not expose internal database models directly as public API responses.
- Keep public directory information separate from patient and staff data.
- Generate API documentation from reviewed contracts and test the contracts in CI.

### 6.1 One authoritative workflow per domain

Every workflow must have one authoritative service and record store.

For appointments, one API owns request creation, slot validation, reservation, confirmation, cancellation and completion. The patient and hospital views are different authorised views of that same workflow. Capacity changes must use database transactions and concurrency controls so two requests cannot reserve the same remaining place.

For blood coordination, one API owns request creation, organisation routing, coordinator ownership, acknowledgment, handover, cancellation and closure. Patient and coordinator views query that same record. A patient-visible status is derived from persisted workflow state, not copied into a second queue.

For pharmacies and clinical features, implement only the catalogue or request scope that has been agreed with the relevant licensed organisation. A catalogue label is not proof of stock; an approved refill request is not proof that a medicine was dispensed.

## 7. Kafka and asynchronous processing

Keep Kafka for asynchronous domain events and background work. It is not the primary database and should not be inserted into every synchronous page interaction.

The required pattern is:

1. The API validates the request and authorizes the actor.
2. The API commits the domain change and its outbox event in the same transaction in the owning domain database.
3. A publisher reads pending outbox rows and publishes the event to Kafka.
4. A consumer processes the event and records an idempotency/inbox result with its own database changes.
5. The consumer acknowledges or commits its offset only after its durable work succeeds.
6. Retry, duplicate delivery, poison messages and manual replay are visible and bounded.

Assume at-least-once delivery. Do not claim that Kafka makes the entire application exactly-once. A send may succeed while the acknowledgement is lost, and consumers may see duplicates. Use stable event IDs, idempotent consumers, conflict detection and transactional storage for business effects.

### 7.1 Event envelope

Every event should use a documented, versioned envelope containing the minimum required metadata:

- event_id
- event_type
- schema_version
- occurred_at in UTC
- producer and domain
- aggregate_id
- organisation context where needed
- correlation_id and causation_id
- actor reference where required
- small, purpose-limited payload

Do not put full patient profiles, document contents, access tokens or unnecessary clinical details into Kafka. Prefer opaque references that an authorised service can resolve through its API. Define topic ownership, partitions, retention, access permissions, schema compatibility and replay rules. Healthcare and Emergency Core must use separate topic namespaces and separately scoped service identities. A healthcare producer must not publish to Emergency Core topics, and an Emergency Core consumer must not gain access to healthcare records. A local or CI broker may be shared only when topic ACLs enforce this separation; production broker topology remains an operational decision.

### 7.2 Failure handling

Before a live integration is considered, design and test:

- bounded retries with backoff and jitter;
- durable deduplication and conflicting-event detection;
- dead-letter or quarantine handling with operator visibility;
- replay with permission, audit and idempotency protection;
- consumer restart and rebalance recovery;
- publisher restart and lost-acknowledgment handling;
- broker and database outage recovery;
- queue age and consumer-lag monitoring;
- schema compatibility and poison-message procedures.

A failed or delayed message must not silently become a successful notification or workflow acknowledgment.

## 8. Notifications and external integrations

Keep notification planning separate from delivery. The API records that a notification is required; a worker checks consent and current recipient routing immediately before sending; a provider adapter sends it; a validated callback or polling process records the provider result.

Delivery states must distinguish at least queued, attempted, provider-accepted, delivered, failed and unknown. A provider receipt is not proof that a person read or acknowledged the message. Only an explicit authorised action by a coordinator can acknowledge ownership.

Do not activate SMS, push, voice calls or automated escalation until a partner has approved recipients, consent, message content, channel order, delivery definitions, retry limits, on-call roster, escalation timings and manual fallback. The currently discussed four-minute backup escalation is a proposed operating rule, not a value to hard-code before the organisation confirms it.

Notifications should contain minimal information. Do not put diagnoses, blood-slip images or detailed health records into SMS, push previews or voice messages. A notification should direct an authorised user to sign in to view permitted details.

## 9. Low-connectivity behaviour

Low-connectivity support must be designed around safe recovery, not simply adding browser storage.

Initial requirements:

- Public information pages should remain lightweight and cacheable.
- Authenticated API operations should show clear pending, confirmed, failed and unknown states.
- Retried create commands must reuse an idempotency key so the same request is not accidentally duplicated.
- The interface must distinguish a locally prepared request from a server-confirmed request.
- Do not show success until the server has confirmed the durable operation.
- Provide a documented manual contact path when the service or network is unavailable.
- Do not cache private patient queues or documents in a service worker by default.
- Do not store sensitive offline drafts in browser storage until the threat model, encryption, expiry, logout behaviour and shared-device risks have been reviewed.

A future offline mode may require encrypted local storage, explicit data expiry, device controls, conflict resolution, revocation handling and careful shared-device behaviour. Browser storage can be cleared, copied or exposed by a compromised device; it is not a substitute for server persistence.

## 10. Security engineering requirements

Use OWASP ASVS 5.0.0 as the initial application-security verification checklist and maintain a threat model that is updated when new data types, roles, integrations or workflows are introduced. ASVS is a verification framework, not a certificate or proof of safety.

Baseline controls:

- HTTPS everywhere and secure transport between trusted services.
- Secure cookies, CSRF protection, session rotation and revocation.
- Server-side authentication and authorization on every protected operation.
- Organisation and resource isolation tests, including attempts to access another organisation's records.
- Output encoding, restrictive Content Security Policy and safe DOM handling.
- Input validation, parameterised database access and bounded request sizes.
- Rate limits and abuse controls for login, recovery and sensitive operations.
- Strict CORS allowlists; CORS is not authentication.
- Safe file-upload design if uploads are later approved.
- Secrets management and key rotation.
- Dependency review, lockfiles, software bill of materials and vulnerability response.
- Least-privilege service accounts for the application, migrations, Kafka producers/consumers and integrations.
- Security logs for sign-in, privilege changes, denied access, data export and sensitive record actions.
- Tested backup restoration and an incident-response process.

Threat-model at least: account takeover, patient-to-patient data exposure, cross-organisation access, staff privilege abuse, malicious insiders, session theft, browser compromise, injection, notification spoofing, replay and duplicate events, compromised integration credentials, database backup exposure, Kafka topic exposure, denial of service and accidental disclosure through logs.

Security testing should include positive and negative permission tests. A successful login test is not sufficient. The target is to make every permission boundary demonstrable in automated tests.

## 11. Privacy, interoperability and jurisdiction

The first real-world service area is expected to be Nepal, so applicable Nepalese laws, health-sector rules, partner policies and data-location constraints must be identified before real records are collected. Do not assume that a United States framework automatically governs a Nepal service. Conversely, do not ignore institutional requirements that may apply to university research conducted in another jurisdiction.

NIST SP 800-63-4 can be used as a useful identity and authentication reference, but it is a United States government publication, not a statement that its requirements are Nepalese law. The responsible institution and qualified local advisers must determine applicable requirements.

Keep the internal domain model independent of any one healthcare exchange standard. If a hospital or government partner requires interoperability, add a reviewed adapter using the appropriate HL7 FHIR resources and version agreed with that partner. Do not claim FHIR compliance merely because fields resemble FHIR concepts.

Before any pilot, document:
- the responsible organisation and data controller/operator roles;
- purpose and lawful basis for each data category;
- consent and withdrawal handling where applicable;
- data access, correction, export and deletion processes;
- retention and backup deletion periods;
- cross-border processing and hosting considerations;
- incident notification and support responsibilities;
- partner agreements and the operating fallback.

For university research involving people or their identifiable data, obtain the institution's required human-subjects or ethics determination before collection. Do not treat IRB as a universal global law or as a substitute for local healthcare obligations.

## 12. Deployment and operations

Separate environments and credentials for local development, CI, synthetic staging and any future approved production environment.

Target deployment boundaries:

- Static public website: public hosting, no secrets or private data.
- Authenticated frontend: served from the approved application origin.
- API: private application network behind a reverse proxy.
- Identity provider: separately configured, protected and backed up.
- PostgreSQL: private network, encrypted backups, restricted database roles.
- Kafka: private network, authenticated clients and topic-level permissions.
- Workers and notification adapters: separate service identities and limited outbound network access.
- Monitoring: health, queue age, consumer lag, failed jobs, database health and security events.

Do not expose database or Kafka ports to the public internet. Define service health checks, structured logs, request correlation IDs, metrics, alert ownership and support procedures. Logs and metrics must not contain sensitive patient content.

Before any non-synthetic use, define recovery objectives with the organisation, test backup restoration, document operational ownership, patching, certificate renewal, secret rotation, incident response and service shutdown. Do not invent availability promises before operating capacity and infrastructure have been measured.

Open-source components are preferred where they fit, but "free software" does not mean free hosting, backups, connectivity, support, audits or maintenance. Keep a lightweight local development profile so the project remains testable on modest hardware. CI can run disposable PostgreSQL and Kafka services for integration testing without requiring every developer to keep the full stack running continuously.

## 13. Testing and acceptance gates

CI should gradually add the following test layers:

| Test layer | Required evidence |
| --- | --- |
| Unit | Domain rules, state transitions, validation, consent and permission policy |
| API integration | Real HTTP requests against a disposable PostgreSQL database |
| Authorization matrix | Allowed and denied cases for every actor, organisation and resource relationship |
| Concurrency | Two users competing for the same appointment capacity or request transition |
| Event integration | Outbox publishing, duplicate delivery, consumer restart, lost acknowledgment and replay |
| Security | Dependency checks, static analysis, secret scanning and targeted dynamic testing |
| Resilience | Database, broker, identity provider and notification-provider outages |
| Accessibility and usability | Keyboard navigation, readable error states, low-bandwidth testing and shared-device review |
| Operational recovery | Backup restore, account revocation, incident handling and service shutdown |

A passing CI workflow proves only the behaviours covered by those tests. It is not a security certification, clinical validation, legal approval or pilot authorisation.

## 14. Proposed implementation sequence

The architecture should be implemented in controlled milestones with explicit exit criteria.

### Milestone 0 — Architecture and repository alignment

- Review and accept or revise this document and the foundation-first direction in ROADMAP.md.
- Confirm the first deployment assumptions without committing to a provider before comparison.
- Confirm domain ownership, account model, data categories and permission matrix.
- Decide which prototype workflows remain useful, which need integration and which should be retired.
- Review PR #129 and other open feature work against the agreed architecture before merging or reworking them.

Exit: one agreed architecture baseline, an aligned roadmap and no conflicting description of the canonical healthcare workflow.

### Milestone 1 — Backend and database foundation

- Create a dedicated healthcare/platform backend rather than adding healthcare routes to the accident-analysis experiment.
- Add environment configuration, health checks, structured logging, migrations and API contracts.
- Stand up disposable PostgreSQL for local and CI tests.
- Keep the legacy combined migration chain only for synthetic regression tests. Separate identity, organisation, blood and notification migration histories and runtime pools are now present.
- Apply the domain migrations to disposable local/CI databases and use the new runtime-login provisioning script with passwords set out of band. Do not use the migration identity for runtime operations.
- Extend the split to person profile, audit and remaining domains when their services are implemented. Notification persistence now has its own database, but provider delivery remains disabled. Keep local development on one PostgreSQL service where needed; do not treat this as production physical isolation.
- Add an outbox table and an initial event envelope, even if no external delivery is enabled.
- Add automated tests for configuration, migrations, transaction rollback and denied-by-default API behaviour.

Exit: a synthetic request can be created and read through the API, committed to PostgreSQL, and accompanied by an outbox record. The browser does not access the database directly.

### Milestone 2 — Identity and organisation access

- Select and configure an OIDC provider.
- Implement server-side sessions and logout/revocation.
- Add person, login identity, organisation, membership and service-identity references.
- Preserve independent person UUIDs and keep optional identity documents separate from authentication and permissions.
- Define guardian relationships and scoped authorization before enabling dependent workflows.
- Implement permission checks and organisation scoping.
- Add synthetic test accounts for patient, coordinator, hospital administrator and platform operator.
- Test cross-user and cross-organisation denial, suspended memberships, revoked sessions and privileged account controls.

Exit: every protected API route has an automated authorization test. No frontend role flag can grant access.

### Milestone 3 — One complete blood-coordination workflow

- Connect patient intake and coordinator workspace to the same blood-coordination API and authoritative blood database. Resolve identity and organisation references through their owning boundaries; do not use cross-database joins or transactions.
- Implement request lifecycle, ownership, acknowledgment, handover, cancellation and history.
- Make updates visible across separate devices and sessions through server reads.
- Keep the existing no-photo/minimal-data rule unless a reviewed requirement changes it.
- Keep manual fallback visible and test stale or lost network responses.

Exit: a synthetic request can be submitted by one test account, viewed and handled by a separately authenticated coordinator account, and its durable history can be independently inspected. No real messages are sent.

### Milestone 4 — Reliable asynchronous events

- Connect the transactional outbox publisher to Kafka.
- Add idempotent consumers, bounded retry and dead-letter handling.
- Add operational monitoring and failure recovery tests.
- Implement notification adapters only in a test environment until partner and privacy approval.

Exit: duplicate publication, consumer restart, delayed processing and provider failure do not create contradictory workflow state or false acknowledgment.

### Milestone 5 — Expand other healthcare domains

- Add appointments through their own API module and appointment database, with atomic capacity reservation inside that database.
- Add provider directory management and organisation verification.
- Add pharmacy and clinician features only with defined partner roles, permitted data and workflow boundaries.
- Retire or clearly archive duplicate preview stores after migration tests.

Exit: each domain has one authoritative service and store, documented APIs, permissions and lifecycle tests.

### Milestone 6 — Independent readiness review

- Complete threat-model review and the selected OWASP ASVS verification scope.
- Review privacy, jurisdiction, partner procedures and operational responsibilities.
- Test low-connectivity behaviour, recovery, backups, access revocation and support.
- Obtain necessary legal, institutional, partner and safety approvals.
- Run a limited, supervised pilot only after all gates are met.

Exit: documented approval from the organisations responsible for the service. A developer decision or passing CI alone cannot satisfy this gate.

## 15. Decisions intentionally left open

These require evidence or partner input rather than guesses:

1. Which OIDC provider best fits the team's hosting, operating and resource constraints?
2. Where will the first trusted application environment be hosted, who operates it, and where may data be stored?
3. Which hospital and blood-service organisation will own the first live workflow and its support process?
4. What exact fields are necessary for the first blood request, and which organisation verifies the request slip?
5. What is the approved staff membership and professional verification process?
6. Which communication channels are accepted by the partner, and what are the real escalation and fallback procedures?
7. What retention, deletion, backup and incident-notification periods apply?
8. Which local legal and health-sector requirements apply to the actual operator and data flows?
9. Which interoperability standard and version, if any, do partner systems require?
10. What availability, recovery and support commitments can the team realistically operate?
11. Can the first operated environment safely share Kafka infrastructure across the healthcare and Emergency Core topic boundaries, or is separate broker infrastructure required?
12. Which domains require independent physical deployments at launch, and which non-clinical databases may share managed cluster infrastructure while retaining separate credentials, network rules, encryption-key access, backups and recovery controls?

Do not resolve these questions by silently hard-coding assumptions into the application.

## 16. Reference standards and technical documentation

These are engineering references to assess and apply where appropriate. They are not claims of certification or automatic legal applicability.

- [OWASP Application Security Verification Standard (ASVS)](https://asvs.owasp.org/) — use stable version 5.0.0 as the initial security verification baseline; check the official project for later stable releases.
- [NIST SP 800-63-4 Digital Identity Guidelines](https://csrc.nist.gov/pubs/sp/800/63/4/final) — identity proofing, authentication and federation reference. It is not automatically binding outside its intended jurisdiction.
- [OpenID Connect specifications](https://openid.net/developers/how-connect-works/) — standard identity layer for authentication and federation.
- [PostgreSQL row security policies](https://www.postgresql.org/docs/current/ddl-rowsecurity.html) — optional database-level defence in depth; policies must be tested with the actual runtime roles.
- [Apache Kafka design and delivery semantics](https://kafka.apache.org/design/) — understand producer, consumer and delivery guarantees before claiming end-to-end exactly-once processing.
- [HL7 FHIR](https://www.hl7.org/fhir/) — consider only where partner interoperability requirements are defined.

## 17. Current status and non-authorisation

This proposal does not add login, create a database, connect Kafka to healthcare, activate notifications, upload patient documents or change Emergency Core dispatch behaviour.

Until the implementation and review gates are completed:

- use synthetic data only;
- do not collect or upload real patient or staff information;
- do not treat a preview, queue, booking or notification plan as a real service;
- do not connect the prototype to hospital, pharmacy, blood-service or emergency operations;
- do not claim regulatory compliance, clinical validation or production security.

The intended next step after review is Milestone 0 repository alignment, followed by the backend and database foundation. Feature expansion should wait until those foundations are demonstrably in place. The foundation-first direction has been accepted as the roadmap priority; individual provider, hosting and infrastructure choices remain open until evidence is reviewed.
