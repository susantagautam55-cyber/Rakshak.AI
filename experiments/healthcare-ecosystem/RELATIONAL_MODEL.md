# Healthcare relational model

Status: architecture reference. Migrations 001–007 implement the initial platform, directory, blood-request, application-session and rate-limit structures; future healthcare tables remain proposals. All examples and tests must use fictional data.

**Important topology note:** this relational model documents the current synthetic prototype schema and its transitional combined PostgreSQL migration set. It is not the accepted target database topology. The target has separate domain databases as defined in [DATABASE_BOUNDARIES.md](DATABASE_BOUNDARIES.md). Split the migration histories and move each table to its owning database before any live or partner data is introduced.

## Scope

The first implementation covers person references, organisations, facilities, memberships and blood coordination. Other healthcare domains are not required in the first migration. Emergency Core remains outside this database.

## Proposed tables

| Table | Key fields | Relationships and constraints |
| --- | --- | --- |
| platform.person | id, access_status, created_at | Permanent opaque UUID for one individual; active or suspended local access state is independent of documents, login accounts and family relationships. |
| platform.identity_link | id, person_id, issuer, subject, status | References person; unique issuer and subject pair; each external login link is active or revoked independently. |
| platform.app_session | id, identity_link_id, person_id, token_hash, csrf_token_hash, created_at, last_seen_at, idle_expires_at, absolute_expires_at, revoked_at | References one exact identity link and person; stores only hashes of the opaque session and CSRF tokens; composite foreign keys keep the identity and replacement session on the same person; idle expiry cannot exceed absolute expiry. |
| platform.session_event | id, session_id, person_id, event_type, reason, occurred_at, replaced_by_session_id | Append-only session lifecycle history for creation, rotation and revocation; composite foreign keys bind the event and any replacement reference to the same person as the session. |
| platform.rate_limit_bucket | key_hash, capacity, refill_window_ms, tokens_remaining, last_refill_at, expires_at | Stores only an HMAC digest for a caller-supplied operation/subject pair and token-bucket state; no raw address or account identifier is stored. Expired buckets are pruned by the restricted database function. |
| platform.person_document (future) | id, person_id, document_type, issuing_country, encrypted_number, keyed_fingerprint, verification_status | Optional government identity evidence. Sensitive storage and verification policy must be approved before migration. |
| platform.person_relationship (future) | id, subject_person_id, related_person_id, relationship_type, status, starts_at, ends_at | Records a relationship between two distinct person records; relationship alone grants no access. |
| platform.guardian_authorization (future) | id, dependent_person_id, guardian_person_id, scopes, status, starts_at, ends_at, review_basis | Separate, scoped and revocable authority for approved dependent actions. Must be rechecked on every protected request. |
| platform.document_verification_event (future) | id, person_document_id, outcome, method, reviewer_reference, occurred_at | Minimal history of document checks; must not contain the document number or image. |
| platform.organisation | id, name, type, status | One organisation may operate multiple facilities. |
| platform.membership | id, person_id, organisation_id, role, status, starts_at, ends_at | References person and organisation; define whether overlapping role periods are permitted before migration. |
| directory.facility | id, organisation_id, name, status | References its operating organisation. |
| blood.request | id, patient_person_id, hospital_facility_id, receiving_organisation_id, status, version, submission_key, created_at, updated_at | References person, facility and organisation. Unique patient and submission key. Version increases on each transition. |
| blood.assignment | id, request_id, membership_id, assigned_at, ended_at | References request and staff membership; preserve previous assignments. |
| blood.transition | id, request_id, sequence, actor_person_id, actor_membership_id, previous_status, next_status, occurred_at, reason | References request and actor; unique request and sequence. |
| integration.notification_attempt | id, request_id, recipient_person_id, channel, status, attempted_at | Delivery status is independent of request status and acknowledgment. |
| outbox.event | id, aggregate_id, event_type, schema_version, payload, created_at, published_at | Event identifier is unique; publish after the domain transaction commits. |

Identifiers should be generated consistently across the application. The initial platform, session and blood tables correspond to the numbered migrations; entries marked future remain proposals. Store timestamps with time zone and display them in the user's local time.

## Person and sign-in access states

Migration 005 adds `platform.person.access_status` (`active` or
`suspended`) and `platform.identity_link.status` (`active` or `revoked`).
The resolver requires both states to be active before returning a person
context. Suspending a person blocks every linked sign-in identity; revoking
one identity link blocks only that provider account. These states do not
delete person records or history and are separate from document verification.

The identity-resolver role cannot directly read or change the two status fields.
A separate session-manager role can check the active identity link and person
when creating or resolving an application session, but cannot modify either
state. Session tokens are stored as SHA-256 hashes and session lifecycle events
are append-only for that runtime role. An account-administration process,
operator permissions and audit procedure must be designed before any live
status changes can be made through the application. Do not add an admin route
as part of the initial blood workflow.

## Relationships

A person may be both a patient and a staff member. A membership connects a person to an organisation; it is not a second person account. A blood request references the patient, the hospital facility and the receiving blood service. A staff assignment references a membership in the receiving organisation. A request has many transitions and notification attempts.

Every individual has an independent person UUID. A child is not represented by a suffix or derivative of a parent's ID. A person may have optional identity-document records, but those records are not the primary key and are not required merely to create a person record.

A relationship connects two people but does not grant permission. Where an approved workflow allows a guardian to act for a dependent, a separate authorization record must specify the dependent, guardian, allowed scopes, review basis, effective period and revocation state. A person may have multiple guardians, and a guardian may have multiple dependants. The authorization must be checked server-side for each protected operation.

The first blood workflow still assumes the requester is the patient. Dependent requests remain disabled until the relationship and authorization process, partner procedures, consent requirements and access rules have been reviewed. See [Person identity and guardian model](PERSON_IDENTITY_AND_GUARDIAN_MODEL.md).

## Consistency rules

1. A request and its initial transition are created together.
2. A transition, request version update and corresponding outbox event are committed together.
3. A repeated submission with the same key and identical content returns the existing request. Reuse with different content is rejected.
4. A transition requires the expected current version and an allowed state change. A conflicting update must be reported rather than silently overwritten.
5. A staff assignment must refer to a membership in the receiving organisation.
6. A notification receipt never changes a request to acknowledged. Acknowledgment requires an explicit staff action.
7. A failed notification does not remove or roll back an already committed request.

## Migration sequence

1. Create platform and directory structures, then person, identity link, organisation, membership and facility.
2. Add application sessions bound to identity links, hashed tokens and lifecycle events.
3. Add privacy-preserving token-bucket rate-limit state and its restricted database function.
4. Add blood request, transition and assignment structures.
5. Add outbox and notification attempt structures, followed by notification and public-content support.
6. Add fictional fixtures and run the acceptance checks in an isolated database.
7. Review the resulting schema and recovery procedure before enabling persistent application use.

The first migration must not include identity-document storage, document verification, guardian relationships or authorization tables, hospital-slip images, medical history, blood compatibility, inventory or pharmacy records. These are future capabilities and must not be created simply to reserve their names. Introduce them only after their data classification, permissions, verification process, retention and deletion rules have been reviewed.

## Synthetic acceptance checks

- Creating a person and linking an external identity succeeds; a duplicate issuer and subject pair is rejected.
- Two members of one family have different person UUIDs; no identifier is derived from a parent's document or person ID.
- A relationship record alone does not authorize a guardian to read or change a dependent's record.
- Expired or revoked guardian authorization is denied on the next protected request.
- A document fingerprint creates only a duplicate candidate and never triggers an automatic person merge.
- A person can have memberships in two fictional organisations.
- A request references an existing patient, facility and receiving organisation.
- Repeating an identical submission does not create a second request.
- Reusing a submission key with different content produces a conflict.
- Two updates against the same request version cannot both succeed.
- A failed transition leaves request state and history unchanged.
- A staff assignment to a different organisation is rejected.
- A notification failure leaves the request visible and unchanged.
- A cancelled request cannot advance through the normal lifecycle.
- A committed transition has a corresponding outbox event.

## Decisions still open

Confirm the first workflow with participating organisations, including which fields are actually needed, how long records are retained, and how requests are closed. Decide physical database boundaries, identity provider, hosting and event infrastructure through the architecture decision register. No real patient data or partner deployment is approved by this proposal.

## Related documents

- [Domain model](DOMAIN_MODEL.md)
- [Database mapping](DATABASE_MAPPING.md)
- [Architecture decisions](../../ARCHITECTURE_DECISIONS.md)
- [Person identity and guardian model](PERSON_IDENTITY_AND_GUARDIAN_MODEL.md)
