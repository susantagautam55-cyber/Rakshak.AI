# Healthcare API contract

Status: proposed for Milestone 0. This is a design contract, not a deployed API. Use fictional data only. Paths and response fields may change after partner review.

## Scope

The first API supports a patient submitting their own blood coordination request and participating staff managing the request. It does not determine medical urgency, compatibility, stock or collection. No slip upload or automated calling is included.

## Current public preview endpoint

The local public server also provides:

| Method and path | Purpose |
| --- | --- |
| GET /api/public/workspace-preview/{profile} | Return workspace types for a fixed fictional profile used by the landing-page preview. |

Supported profiles are `patient`, `doctor`, `hospital`, `ambulance`, `blood_coordination` and `pharmacy`. The response contains only a `workspaces` array of `{ "type": "..." }` values. The endpoint passes fixed fictional memberships through the backend workspace model. Unknown profiles return 404 and non-GET methods return 405.

This endpoint is a UI preview, not part of the proposed signed-in API. It does not authenticate users, retrieve real memberships, identify an organisation or grant access. It is available through the local public server only.

## Database access boundary

The current backend includes a separate PostgreSQL security bootstrap that
defines non-login permission roles for patient blood operations, coordinator
operations, hospital read-only access, public content reading and outbox
publication. Column grants limit which fields each role can read or change.
Hospital and coordinator roles do not receive the patient person identifier;
hospital access is read-only; and the outbox publisher has no direct table
privileges. It can execute fixed-purpose functions to claim pending events
inside its transaction and mark a specified pending event as published.

Row-level security is enabled for membership, blood requests, transitions,
outbox events and public content. Patient rows are scoped by the current
person, coordinator rows by the receiving blood-service organisation, hospital
rows by the selected facility, and public content by its publication window.
The backend's request-context database wrapper sets these values only for the
current database transaction so they do not remain on a pooled connection.
Patient write policies restrict request creation to the initial submitted
state and initial history entry. Coordinator history writes must match the
current principal and an active coordinator membership in that organisation.

The bootstrap file is not a numbered schema migration and must be applied by
a privileged deployment operator after reviewing the schema. It creates
non-login group roles only. Separate application login roles and credentials
must be provisioned for each runtime process with only the necessary group
membership. Runtime logins must not own tables or have superuser, role-creation
or row-security-bypass privileges. The function-owner role is a separate
non-login exception, is never granted to application logins, and owns two
fixed-search-path functions plus only the outbox columns needed to claim and
mark pending events. It is the sole row-security-bypass role in this role set.

These controls are groundwork, not a deployed authentication system. The
provider-neutral identity resolver and trusted route-context builder are now
implemented and tested with fictional sessions, but no identity provider,
actual session-verification adapter, login/session integration, service login
credentials or deployed database roles are configured. The route context must
be created from a verified server-side session and database membership
lookup; it must never come from browser-supplied identifiers. The patient,
coordinator and hospital route factories remain unmounted until a real session
adapter and HTTP security integration are implemented and reviewed.

The required provider callback, application session, cookie, CSRF and
revocation controls are described in
[Sign-in and session security](SESSION_SECURITY.md). That document is the
security checklist for implementing the session-verification adapter and
before mounting the protected routes.

## Verified identity and route context

The backend now defines a server-side identity-context resolver and route-
context builder. The session verifier is an injected application adapter; it
must validate the actual incoming session and return verified issuer, subject,
session ID and expiry values. The resolver uses issuer and subject to find an active
`platform.identity_link` that belongs to a person whose local
`access_status` is active. Revoked links and suspended people are rejected
before membership loading. The resolver does not use email as the account
key and does not accept a person ID from the request body, URL or query string.
When no eligible local identity is available, protected routes return the
generic `ACCOUNT_UNAVAILABLE` response rather than exposing whether a link
exists or whether a person is suspended.

After resolving the local person, the backend reads that person's active,
in-date memberships and available workspaces under transaction-local database
context. It always provides the patient workspace and adds organisation or
facility workspaces from the person's current memberships. A person may have
more than one workspace or more than one organisation membership.

The route-context builder accepts only a principal created by the resolver
and rejects an expired principal. For coordinator and hospital operations it
checks the selected membership against the resolved membership list, then
asks the database-backed membership authoriser to check it again before
producing route context. A revoked or expired membership is denied even when
an earlier identity result still contains it. Patient context is derived only
from the verified local person identifier.

No identity provider has been selected and no session verifier, login flow,
cookie, session revocation store or account-linking process is configured.
The verifier adapter contract is not a working sign-in system. It must verify
the provider signature, issuer, audience, expiry and not-before claims and
apply session revocation and rotation rules. Cookie-authenticated state
changes also need CSRF and origin protections. The patient, coordinator and
hospital route factories remain unmounted until these pieces are supplied and
reviewed.

The current API contract does not expose identity-document submission,
document verification, dependent-profile or guardian-authorization routes.
The patient blood-request route remains self-request only; a client cannot
supply another person's ID to act on their behalf. Government documents are
optional evidence and are not application identifiers. A relationship between
people does not grant access. Any future dependent workflow must follow the
separate [Person identity and guardian model](PERSON_IDENTITY_AND_GUARDIAN_MODEL.md)
and the reviewed access-control matrix.

The backend also contains a composition adapter,
`createAuthenticatedBloodRoutes`, which resolves the incoming server
request's identity and creates the patient or selected staff context before
calling protected route factories. Its separate directory method preserves
public access to active facility and blood-service directory reads. It forwards only the approved patient submission
or coordinator transition fields. Person IDs, membership IDs and audit actor
fields supplied in request bodies are not forwarded as authority. The
coordinator and hospital selection values are treated only as selectors and
must pass the membership checks again.

This adapter is not mounted and does not start an HTTP server. The actual
session verifier and HTTP security controls remain required.

The authenticated composition adapter also defines the response
projection for `GET /api/v1/me`: local person ID, active memberships,
organisation/facility labels and available workspace types. External issuer,
subject, session identifiers and tokens are not returned. The adapter method
is implemented for this response, but no HTTP route is mounted yet.

## Patient blood-request operation layer

The backend now contains a patient service and a separate route factory for the first patient operations:

| Method and path | Purpose |
| --- | --- |
| GET /api/v1/directory/facilities | Return active participating facilities. |
| GET /api/v1/directory/blood-services | Return active blood-service organisations. |
| POST /api/v1/blood/requests | Submit a minimal blood coordination request for the current person. |
| GET /api/v1/blood/requests | Return the current person's paginated request history. |
| GET /api/v1/blood/requests/{id} | Return one request and its transition history when it belongs to the current person. |

These operations are implemented as `createPatientBloodService` and `createPatientBloodRouter`. The router receives a person context from its caller; it does not perform sign-in itself. It is deliberately not mounted on the local public server. It must only be connected after the application has a verified identity context. The public preview server still exposes news, notices and fictional workspace previews only.

The backend also contains an internal `createBloodCoordinatorService` for organisation-scoped queue listing, request detail and workflow transitions. It returns the requesting facility name, request status and transition history for the supplied receiving-organisation ID. It deliberately omits the patient person ID from the coordinator read model. A transition locks and updates the request within that receiving organisation, checks the expected version and allowed next state, and commits the request, transition history and outbox event together. The service is an internal domain operation and must not be exposed directly to HTTP callers.

An unmounted `createCoordinatorBloodRouter` factory now describes the intended staff endpoints:

| Method and path | Purpose |
| --- | --- |
| GET /api/v1/organisations/current/blood/requests | List the active organisation's requests with bounded cursor pagination. |
| GET /api/v1/organisations/current/blood/requests/{id} | Read one request and its transition history within that organisation. |
| POST /api/v1/organisations/current/blood/requests/{id}/transitions | Record an allowed transition for a request within that organisation. |

The route factory requires a database-backed membership authoriser. Before every queue, detail or transition operation, it verifies that the caller's principal and selected membership belong to the requested organisation, that the membership has the `coordinator` role, that the membership and organisation are active, and that the membership is within its validity dates. Transition audit actor details are taken from the verified membership result. The route factory does not authenticate a person or verify identity-provider tokens by itself; its trusted context is intended to be created by the provider-neutral identity resolver and route-context builder. The factory remains unmounted until a real server-side session verifier and HTTP security integration are connected.

The backend also contains an internal `createHospitalBloodService` for read-only outgoing request history. It lists requests by the supplied hospital facility ID and returns one request with its transition history only when the request belongs to that facility. The result includes the receiving blood-service name and omits patient person identifiers. The service is an internal domain operation and must not be exposed directly to HTTP callers.

An unmounted `createHospitalBloodRouter` factory describes the intended read-only hospital endpoints:

| Method and path | Purpose |
| --- | --- |
| GET /api/v1/facilities/current/blood/requests | List requests submitted against the active facility context, with bounded cursor pagination. |
| GET /api/v1/facilities/current/blood/requests/{id} | Read one facility-scoped request and its transition history. |

The route factory requires the database-backed membership authoriser. Before every read, it verifies that the caller's person and selected membership match an active `hospital_staff` membership in the organisation that owns the selected active facility, and that the membership is within its validity dates. The factory relies on the provider-neutral identity resolver and route-context builder for trusted person context, but no real session verifier or HTTP composition is connected. The factory remains unmounted until that integration is completed and reviewed.

A new request is accepted only when the selected facility and receiving organisation are active and the receiving organisation is a blood service. The request stores the current person ID supplied to the service, a submission key, facility and receiving organisation. It does not accept patient IDs, names, phone numbers, blood group, units, diagnoses or uploaded slips from the request body.

## Endpoints

| Method and path | Purpose |
| --- | --- |
| GET /api/v1/me | Return the current person reference and available organisation memberships. |
| GET /api/v1/directory/facilities | List participating hospital facilities. |
| GET /api/v1/directory/blood-services | List participating blood services. |
| POST /api/v1/blood/requests | Submit a request for the current person. |
| GET /api/v1/blood/requests | List the current person's requests in the implemented patient route factory. A staff queue route is proposed separately and is not mounted. |
| GET /api/v1/blood/requests/{id} | Return request details and visible transition history. |
| POST /api/v1/blood/requests/{id}/transitions | Record an allowed workflow transition. |
| POST /api/v1/blood/requests/{id}/assignments | Assign a receiving organisation staff membership. |

List endpoints use cursor pagination with a bounded page size. The server determines the current person and validates the selected organisation context. Do not accept a patient identity from the submission body.

## Submission

Example request:

```json
{
  "submissionKey": "fictional-submission-001",
  "hospitalFacilityId": "facility-001",
  "receivingOrganisationId": "service-001"
}
```

Return 201 with the request identifier, status, version and timestamps. An identical retry using the same person and submission key returns the existing request with 200. Reusing the key with different content returns 409. The facility and receiving organisation must be participating and active.

```json
{
  "id": "request-001",
  "status": "submitted",
  "version": 1,
  "createdAt": "2026-01-01T10:00:00Z",
  "updatedAt": "2026-01-01T10:00:00Z"
}
```

## Transitions

```json
{
  "expectedVersion": 1,
  "nextStatus": "acknowledged",
  "reason": "Staff reviewed the request"
}
```

The server checks the current state, actor and receiving organisation membership. The request update, transition history and outbox event commit together. Return the updated version. A stale version or invalid transition returns 409 without changing the request.

The active request progression is:

| Current state | Allowed next states |
| --- | --- |
| submitted | acknowledged, cancelled, expired |
| acknowledged | coordinating, cancelled, expired |
| coordinating | ready_for_collection, cancelled, expired |
| ready_for_collection | closed, cancelled |
| closed | none |
| cancelled | none |
| expired | none |

The `expired` state is represented in the lifecycle model, but an automatic expiry schedule is not enabled. Its timing and operational handling require partner agreement.

Patient cancellation and staff closure rules require partner confirmation. Do not implement an automatic expiry schedule until the policy is agreed. An explicit acknowledgment is different from notification delivery.

## Response conventions

Use 400 for malformed input, 401 for missing authentication, 403 for an unavailable action or local account, 404 for an unavailable resource, 409 for a state or version conflict, and 500 for an unexpected failure. A missing, revoked or suspended local identity returns the same generic `ACCOUNT_UNAVAILABLE` code so callers cannot infer whether an account or identity link exists. Return a stable error code and a short user-facing message. Do not expose internal exception details.

```json
{
  "error": {
    "code": "REQUEST_VERSION_CONFLICT",
    "message": "This request has changed. Refresh and try again."
  }
}
```

## Frontend behaviour

Show pending, empty, success and failure states. Preserve the submission key while retrying the same submission. Refresh the request after a conflict. Show acknowledgment, coordination underway and collection readiness as separate states. Never display a notification receipt as staff acknowledgment.

## Open decisions

Confirm partner roles, queue visibility, cancellation and expiry rules, pagination limits and retention before implementation. Slip upload, contact details, notification escalation and real patient use remain outside this milestone.

## Related documents

- [Domain model](DOMAIN_MODEL.md)
- [Relational model](RELATIONAL_MODEL.md)
- [Event contract](EVENT_CONTRACT.md)
