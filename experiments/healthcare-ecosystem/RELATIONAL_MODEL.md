# Healthcare relational model

Status: proposal for Milestone 0 review. No migrations or live database are introduced by this document. All examples and tests must use fictional data.

## Scope

The first implementation covers person references, organisations, facilities, memberships and blood coordination. Other healthcare domains are not required in the first migration. Emergency Core remains outside this database.

## Proposed tables

| Table | Key fields | Relationships and constraints |
| --- | --- | --- |
| platform.person | id, created_at | Stable application identifier; one person may have several memberships. |
| platform.identity_link | id, person_id, issuer, subject | References person; unique issuer and subject pair. |
| platform.organisation | id, name, type, status | One organisation may operate multiple facilities. |
| platform.membership | id, person_id, organisation_id, role, status, starts_at, ends_at | References person and organisation; define whether overlapping role periods are permitted before migration. |
| directory.facility | id, organisation_id, name, status | References its operating organisation. |
| blood.request | id, patient_person_id, hospital_facility_id, receiving_organisation_id, status, version, submission_key, created_at, updated_at | References person, facility and organisation. Unique patient and submission key. Version increases on each transition. |
| blood.assignment | id, request_id, membership_id, assigned_at, ended_at | References request and staff membership; preserve previous assignments. |
| blood.transition | id, request_id, sequence, actor_person_id, actor_membership_id, previous_status, next_status, occurred_at, reason | References request and actor; unique request and sequence. |
| integration.notification_attempt | id, request_id, recipient_person_id, channel, status, attempted_at | Delivery status is independent of request status and acknowledgment. |
| outbox.event | id, aggregate_id, event_type, schema_version, payload, created_at, published_at | Event identifier is unique; publish after the domain transaction commits. |

Identifiers should be generated consistently across the application. Choose the exact PostgreSQL types during migration design. Store timestamps with time zone and display them in the user's local time. The table names and columns above are provisional, not executable SQL.

## Relationships

A person may be both a patient and a staff member. A membership connects a person to an organisation; it is not a second person account. A blood request references the patient, the hospital facility and the receiving blood service. A staff assignment references a membership in the receiving organisation. A request has many transitions and notification attempts.

The first workflow assumes the patient submits their own request. Requests for dependants or other people require a separate model and partner review.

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
2. Create blood request, transition and assignment structures.
3. Create outbox and notification attempt structures.
4. Add fictional fixtures and run the acceptance checks in an isolated database.
5. Review the resulting schema and recovery procedure before enabling persistent application use.

The first migration must not include hospital-slip images, medical history, blood compatibility, inventory or pharmacy records. Do not create future domain tables simply to reserve their names.

## Synthetic acceptance checks

- Creating a person and linking an external identity succeeds; a duplicate issuer and subject pair is rejected.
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
