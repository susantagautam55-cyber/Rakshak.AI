# Healthcare feature and database mapping

Status: design proposal with synthetic backend groundwork. The backend folder
contains draft PostgreSQL migrations and unmounted route factories for the
first blood workflow. These files do not mean a canonical or production
database has been deployed, an account system is live, or real patient records
are supported. This document records logical ownership for the proposed
foundation; it does not define a final clinical data model or permission to use
real information.

The source of truth for architectural decisions is the root
[ARCHITECTURE.md](../../ARCHITECTURE.md), with milestone order in
[ROADMAP.md](../../ROADMAP.md). If this mapping conflicts with either document,
the architecture and roadmap take precedence.

## Initial database recommendation, pending Milestone 0 review

The starting recommendation is one PostgreSQL database for the first
healthcare modular monolith, with separately owned schemas, runtime roles and
migrations for bounded domains. This keeps the first blood workflow and its
transactional outbox within one database transaction while limiting
cross-domain access.

This is not a commitment that every healthcare feature must always share one
physical database. Milestone 0 must compare the initial recommendation with
separate physical databases for domains such as blood coordination,
appointments and pharmacy. Consider data sensitivity, partner ownership,
legal and data-location requirements, independent availability and recovery,
backup and migration operations, cross-domain transactions, event consistency
and the team's ability to operate each database.

A separate database per UI page is not a useful boundary. A separate database
per business domain may be justified where the trust boundary, data
classification, operational owner or recovery requirement is genuinely
different. If domains are physically separated, they must integrate through
documented APIs and versioned events; cross-database workflows must handle
partial failure and eventual consistency rather than assuming a shared
transaction.

Emergency Core remains a separate system and database under either option.
The healthcare service must never receive Emergency Core database credentials.

The hosting model (managed service or self-hosted deployment), data location,
backup service and operating owner remain undecided. Compare operational cost,
security maintenance, recovery, availability and low-resource development
before choosing a provider.

Emergency Core is not a schema in the healthcare database. It retains a
separately owned database and service identity. Healthcare application roles
must not have credentials or grants to Emergency Core storage. Local or CI
infrastructure may be shared only with separate disposable databases, roles
and credentials. Healthcare and Emergency Core event topics also use separate
namespaces and service permissions. No healthcare workflow may create,
approve or trigger an emergency dispatch action.

## Proposed logical schemas

| Schema | Candidate records | Ownership and boundary |
| --- | --- | --- |
| `platform` | Person references, external identity links, organisations, memberships, service identities, optional identity-document evidence, person relationships and scoped guardian authorizations | Every person has an opaque UUID. Identity documents are optional and separately protected. A family relationship does not grant record access. Document and guardian tables are future work, not part of the first migration. |
| `directory` | Facilities, provider profiles, service listings and public contact references | Only reviewed provider information. A listing is not proof of current availability, professional status or stock. |
| `care` | Patient-controlled request references and consent records needed for an approved workflow | Minimum metadata only. Not a general electronic medical record or unrestricted clinical history. |
| `appointments` | Appointment requests, slot definitions, reservations and lifecycle events | One API owns slot capacity and reservation transactions. Capacity must be concurrency-safe. |
| `blood` | Blood requests, coordination assignments, roster references and workflow transitions | The initial end-to-end workflow. No compatibility, stock, donor matching or hospital-slip verification claims. |
| `pharmacy` | Approved catalogue entries and future refill-request metadata | A catalogue is not inventory; a request is not prescribing, dispensing or fulfilment. |
| `audit` | Minimal access, denied-access, membership and workflow-change events | Append-only for ordinary application roles; access, retention, export, backup and tamper detection require separate controls. |
| `integration` | Notification plans, provider attempts, delivery receipts, inbound callbacks and consumer inbox/deduplication state | Delivery is distinct from human acknowledgment. Do not put health details or documents in notification payloads. |
| `outbox` | Versioned events committed atomically with domain changes | The publisher retries safely; consumers handle duplicate and conflicting events. |

These are proposed schema boundaries, not a demand to create every schema in
the first migration. Milestone 1 should create only the minimum structures
required for identity references, organisations, memberships, audit and the
first synthetic workflow.

## Domain ownership

| Workflow or view | Owning schema | Notes |
| --- | --- | --- |
| Patient account and organisation membership | `platform` | A person can hold multiple approved memberships without duplicate person accounts. |
| Provider and facility discovery | `directory` | Public directory information is separated from patient requests. |
| Patient consent for a defined workflow | `care` | Consent is not a substitute for authentication or staff authorization. |
| Blood request and coordinator queue | `blood` | Patient and coordinator views read the same persisted request and transition history. |
| Hospital appointment workflow | `appointments` | Patient and hospital views use one service and one reservation record. |
| Pharmacy catalogue or approved refill request | `pharmacy` | Build only after a licensed partner and permitted workflow are defined. |
| Notification delivery tracking | `integration` | A provider receipt does not prove that a staff member read or accepted a request. |
| Audit history | `audit` | Do not store passwords, tokens, medical notes or document contents in audit events. |
| Asynchronous event publication | `outbox` | Write the event in the same transaction as the domain change. |
| Emergency Core incident lifecycle | Separate Emergency Core database | Outside the healthcare database and inaccessible to healthcare runtime roles. |

## Identity and relationship rules

- Give every individual a permanent, opaque `platform.person.id` UUID. Never derive it from a citizenship number, passport number, email, phone number, date of birth or another person's identifier.
- Store the identity-provider issuer and subject as the external login identity key. Do not use a mutable email address as the primary account identifier.
- Model person accounts, login identities, government identity documents, organisation memberships, professional verification, patient consent and guardian authorization as separate concepts.
- Government identity documents are optional evidence, not login credentials or application primary keys. Do not add document numbers to `platform.person`.
- If a future workflow requires retaining a document number, require approved purpose and retention rules, authenticated encryption with keys outside the database, a keyed fingerprint for duplicate-candidate detection where justified, and dedicated permissions. Do not store plain hashes or expose full numbers in routine API responses, logs, audit descriptions, events or notifications.
- A matching document fingerprint is only a duplicate candidate. Never automatically merge people or transfer records from a matching number.
- Give each child an independent person UUID. Record parent or guardian relationships between person records; never create a child ID by appending a letter or suffix to a parent's ID.
- A relationship alone does not grant access. A separate guardian authorization must define the exact dependent, guardian, permitted scopes, review basis, effective period and revocation state. Recheck it on every protected request.
- A person may have multiple guardians, and one guardian may have multiple dependants. A guardian does not receive unrestricted access by default.
- When a dependent becomes eligible to manage an account, link their own verified login identity to the existing person record. Do not create a replacement person record. Age, consent and safeguarding thresholds require jurisdiction- and service-specific review; do not hard-code 18 as a universal legal threshold.
- A doctor may also use patient features through the same person account. A patient relationship and its consent scope do not grant a clinician unrestricted access to other requests or records.
- Verify organisation membership before granting access to an organisation's queues. A self-selected role in the browser is never proof.
- Give each runtime module and worker only the database permissions needed for its documented task. Migration credentials must not be used at runtime.
- Use row-level security only as additional defence after application permissions and connection-pool behavior have been tested.

The detailed person, document and guardian proposal is in [Person identity and guardian model](PERSON_IDENTITY_AND_GUARDIAN_MODEL.md). It must be reviewed before any document or guardian tables are added.

## Verified identity and workspace context

The backend contains a server-side identity-context resolver. A future
session-verification adapter must validate the incoming session and return a
verified issuer, subject, session ID and expiry. The resolver maps the
issuer-and-subject pair to one active local `platform.identity_link` record
that belongs to a person whose `access_status` is active. A revoked identity
link or suspended person is rejected before memberships are loaded. It then
loads only that person's active and in-date memberships using transaction-
local person context. A mutable email address is not an identity key.

Migration 005 adds the local `platform.person.access_status` values
`active` and `suspended`, plus `platform.identity_link.status` values
`active` and `revoked`. These controls are independent: suspending a person
blocks all their linked sign-in identities; revoking one link blocks only
that external identity and does not automatically disable any other active
link. The identity resolver can read these fields but cannot change them.
No account-administration endpoint is implemented.

A frozen principal is registered as verified inside the application process.
The route-context builder rejects fabricated principal objects. Patient
context is built from the verified local person ID. Coordinator and hospital
contexts require a membership present in the resolved list and then recheck
that membership against PostgreSQL before creating the route context. This
allows one person to have several workspaces without treating a client-selected
role as authorization.

The new `rakshak_identity_resolver` role is a non-login permission group. It
can resolve issuer/subject links and inherit the limited membership-reader
permissions. It has no blood-request access. A future identity resolver
process must use a separate login credential granted only this role.

No session verifier, identity provider, account-linking flow, login cookie or
session revocation store is configured. The resolver defines the boundary
around a future verifier; it does not authenticate users by itself. Route
factories remain unmounted until a real server-side session adapter and
HTTP/session protections, including CSRF protection for cookie-authenticated
writes, have been implemented and reviewed.

## Runtime database permissions

The healthcare backend now has a proposed least-privilege role bootstrap in
`backend/security/001_runtime_roles.sql`. It creates non-login permission
roles for identity resolution, patient blood operations, coordinator
operations, hospital read-only access, public content reading and outbox
publication. The membership-reader role is inherited by the identity resolver,
patient, coordinator and hospital roles.

The bootstrap file is separate from numbered schema migrations because role
creation requires elevated database privileges and PostgreSQL roles exist at
the cluster level. Run it after the schema migrations as a privileged
deployment operator. Create separate login identities outside this file and
grant each process only its required permission role. Runtime identities must
not own the tables or have superuser, role-creation or row-security bypass
privileges. The isolated outbox function-owner role is the only application-
adjacent role with row-security bypass; it is non-login, is not granted to
runtime identities, and owns fixed-search-path functions that only claim pending events and stamp
an identified pending event.

The initial grants are column-specific. Hospital and coordinator roles cannot
read the patient person identifier. Hospital access is read-only. The outbox publisher has no direct table privileges. It can execute the two
fixed-purpose claim and publication functions; it cannot select or update the
outbox table directly.
Public content access is limited by row-level security to currently published
news and notices.

Row-level security is enabled for memberships, blood requests, blood
transitions, outbox events and public content. Request policies require a
transaction-local person, receiving-organisation or facility context. The
backend uses `createRequestContextPool` to set this context on the database
connection for each transaction, then clears it automatically when the
transaction ends. The context must be sourced from a verified server-side
identity and membership process, never from browser input.

The route factories remain unmounted. The current role bootstrap does not
create login accounts, select an identity provider or deploy database
credentials. Database owners and superusers can bypass ordinary row policies,
so they must never be used as application runtime identities. The explicit
grant list must be reviewed whenever a new table or column is added.

## Before implementation

- Confirm the first synthetic workflow and its minimum required fields.
- Review the permission matrix for patient ownership and organisation scope.
- Define migration, rollback, backup and restoration procedures.
- Define audit event fields and retention before storing any user information.
- Keep notification payloads minimal and delivery separate from acknowledgment.
- Keep hospital-slip upload out of the first backend milestone.
- Keep Emergency Core in its separately owned data boundary.
- Test transaction rollback, duplicate requests, concurrent workflow changes
  and denied cross-user or cross-organisation access.
- Use synthetic identities and fictional records only.

## Current implementation

The current healthcare portal and domain modules remain preview code. The
backend contains draft PostgreSQL migrations, query and transaction modules,
unit tests, and unmounted route factories for the synthetic blood workflow.
The migration set creates initial `platform`, `directory`, `blood` and `outbox`
schemas, including person, external identity link, organisation and membership
records. Migration 005 adds a local active/suspended access state to person
records and an active/revoked state to each external identity link. The
identity resolver can read these states but cannot modify them. A database-backed membership authoriser checks active organisation or
facility membership and allowed roles before coordinator and hospital route
factories access their services. The separate role bootstrap now defines
non-login runtime permission groups, column-level grants and row-level policies
for the blood workflow and public content. PostgreSQL integration tests run
those roles against an isolated database.

This is not a live account system. The identity resolver and route-context
builder are implemented, but there is no selected identity provider, session
verifier, verified login session, HTTP composition, deployed canonical
database or live healthcare API. The route factories remain unmounted. Their
`principal.personId` must come from a future verified server-side session, not
from browser input. PostgreSQL integration tests and end-to-end authorization
tests remain required. PR #129 proposes additional tab-scoped appointment and
blood workflows, but remains open and unmerged. Browser state in those previews
is not a durable data store.

## Domain model

See [Healthcare domain model](DOMAIN_MODEL.md) for proposed entities, request states and synthetic acceptance examples.
