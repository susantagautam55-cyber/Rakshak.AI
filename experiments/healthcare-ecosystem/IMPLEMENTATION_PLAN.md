# Healthcare implementation plan

Status: proposed Milestone 0 plan. This is not approval for live use. Begin with fictional data in an isolated local environment.

## Module structure

| Module | Owns | Uses |
| --- | --- | --- |
| Platform | Person references, identity links and memberships | External identity provider |
| Directory | Participating organisations and facilities | Platform organisation references |
| Blood | Requests, assignments and transition history | Platform and directory references |
| Integration | Notification attempts and delivery adapters | Committed blood events |
| Outbox | Durable event publication records and publication worker | Kafka |

Keep modules in one backend deployment initially. Each module exposes application operations to other modules rather than allowing direct writes to its tables. Emergency Core remains a separate application boundary and data store.

## Proposed sequence

### 1. Local foundation

Agree on runtime and dependency versions. Set up a separate healthcare backend entry point, configuration validation, a local PostgreSQL database and a local Kafka environment. Keep the existing experiment intact. Document startup and shutdown steps suitable for a small development machine. Do not require every optional component for basic local development.

### 2. Persistence

Create migrations in the order described in the relational model. Add fictional fixtures and a repeatable reset procedure for the isolated development database. Verify constraints and transaction rollback before connecting the API.

### 3. Application operations

Implement request submission, retrieval, staff acknowledgment and allowed transitions. Keep state rules in the blood module. Commit request changes, history and outbox records together. Test retries and concurrent updates before connecting the interface.

The first patient operation layer is now present: active facility and blood-service directory reads, transactional request submission, patient-scoped request history and detail, and a route factory for these operations. New submissions check that both selected directory records remain active and that the receiving organisation is a blood service. The patient route factory receives a person context from its caller; it is not a sign-in implementation and is not mounted on the public server. The coordinator service provides an organisation-scoped request queue and detail with transition history. It includes the requesting facility name but omits the patient person ID from the coordinator response. It can also record an allowed workflow transition within the supplied receiving organisation, using a row lock, expected version, transition history and outbox event in one transaction. The hospital service provides facility-scoped request reads and history without patient identity fields. Coordinator and hospital route factories now use a database-backed membership authoriser that checks the verified person, membership, allowed role, organisation or facility scope, status and validity dates. Unit and PostgreSQL integration tests cover valid access and denial cases. The route factories remain unmounted because no real identity-provider verifier, application session or authenticated HTTP composition is connected yet.

### 3A. Identity and trusted request context

The backend now contains a provider-neutral identity-context resolver. It
expects a future session-verification adapter to validate the incoming
session, maps the verified issuer and subject to a local person record, and
loads that person's active organisation and facility memberships. It creates
the available workspace list without treating a browser-selected workspace
as an authorization decision.

A route-context builder accepts only a principal created by the resolver
and rejects a session that has expired since the initial resolution. Patient
route context is derived from that person. Coordinator and hospital contexts
use the selected membership only as a selector, check that it belongs to the
resolved identity and then revalidate it against the database before creating
the route context. The identity resolver uses a restricted non-login database role. That role
cannot directly read identity-link subject/status columns or person access
status. It calls the narrowly scoped `platform.resolve_active_identity`
function, owned by a separate non-login role with only the column reads needed
for the lookup. The function returns the local person UUID only when the
identity link and person are active. The function-owner role has no
post-install schema-creation permission and does not bypass row-level security.
The resolver then loads active memberships using a separate membership-reader
permission. No account-administration endpoint is included.

An authenticated-route composition adapter now calls the identity resolver,
builds the route context and only then invokes the existing patient,
coordinator or hospital route factory. It forwards only approved patient
submission and coordinator transition fields; person, membership and actor
fields supplied in request bodies are removed. The adapter also defines a minimal account summary for the future `GET /api/v1/me` endpoint, returning local memberships and workspaces without external identity or session identifiers. This method is not mounted as an HTTP endpoint yet.

A provider-neutral application session store is now implemented for fictional
identities. It stores only hashes of a 256-bit random session token and a
separate CSRF token, binds the session to an active local identity link, applies
configured idle and absolute expiry, rotates sessions transactionally without
extending the absolute expiry, and records append-only lifecycle events. The
session manager role has narrow column and table permissions.

The unmounted browser-security module now provides strict session-cookie
parsing, host-only session and CSRF cookie builders, a cookie-backed session
verifier, exact origin allowlisting and session-bound CSRF validation for
state-changing methods. These are tested helpers only; they do not set browser
cookies or guard a live HTTP route.

A database-backed token-bucket rate limiter is also implemented. It uses
HMAC digests rather than storing raw source addresses or account identifiers,
supports separate explicit policies for each operation, shares counters
atomically across application instances, and refills gradually rather than
resetting at a fixed-window boundary. Its runtime role can execute one
restricted database function and cannot directly access the bucket table.
Database errors propagate so a future protected endpoint can fail closed.

No identity provider, provider callback, login or logout endpoint, configured
production origin or account-linking process has been selected or connected.
The provider response verifier, deployment rate-limit policies and HTTP
composition still need to be implemented and reviewed. Keep the route factories
unmounted until that integration is complete and tested.

Before wiring the authenticated-route adapter into the HTTP server, complete
the remaining provider and HTTP security design in
[Sign-in and session security](SESSION_SECURITY.md). Do not set a login cookie
or connect the request guard or rate limiter until the selected provider,
production origin, rate-limit policies and recovery controls have been reviewed.

### 3B. Person identity and guardian model

The person identity design is documented in
[Person identity and guardian model](PERSON_IDENTITY_AND_GUARDIAN_MODEL.md).
Every individual has an independent, permanent person UUID. Citizenship,
passport and other government identity documents are optional evidence and
must not become a primary key, login credential or family identifier.

Children receive their own person records even when they have no document or
login account. Parent and guardian relationships connect separate person
records, but a relationship alone grants no access. Any future dependent
workflow must use a separately reviewed, scoped and revocable guardian
authorization that is checked by the backend on every protected request.

Do not add document-number storage, document verification, guardian
authorization tables or dependent request routes in this step. First review
the accepted document types, verification method, encryption and key
management, retention and deletion, guardian evidence, consent, disputes,
age-related rules and partner responsibilities. Local person suspension and
external identity-link revocation are checked by the restricted identity lookup
function. The application resolver role cannot directly read or change those
states. Any future management endpoint must add reviewed operator permissions
and an audit event before it is enabled. The
current blood workflow remains self-request only. Keep all examples fictional.

### 4. API and interface

Implement the agreed API contract and connect the existing healthcare interface to it. Preserve the general landing page and show role-specific features after identity and membership are established. Avoid a second copy of the interface. Show pending, empty, conflict and failure states.

The shared landing page now links to the existing role pages through a fictional workspace selector. The patient page groups the current blood-coordination and appointment/refill sample workflows in one place. This is navigation only: it does not create a signed-in session or connect the patient blood-request API. The remaining interface work is to connect patient directory, submission and request-history operations to the backend, then connect the staff queues to the already implemented coordinator and hospital services. This must wait until the real session verifier, application session lifecycle and authenticated HTTP boundary are implemented and tested.

The hospital workspace preview now shows a fictional facility summary, a sample list of outgoing blood-coordination requests, request timelines and facility-readiness items. Its status filters run locally in the browser. The records are static examples; this page does not read from the backend, identify a real facility, show patient information or perform hospital operations. The backend now also has an internal, read-only hospital blood service that lists outgoing requests by facility and returns facility-scoped detail with transition history and receiving blood-service names. An unmounted hospital route factory maps the read endpoints and requires a facility context established by the authenticated route adapter after database-backed membership verification. Connecting this workflow still depends on the real session layer, an agreed hospital process and HTTP integration.
The blood-coordination preview now lets a fictional requester select the requesting hospital and receiving blood-service organisation. The coordinator queue shows both organisation references alongside the request status. The patient view can select among requests created in that sample requester session and review the patient-facing status history. The coordinator view keeps its separate organisation queue and staff controls. These are sample directory entries and in-memory request records; the preview does not verify a real facility, create separate user sessions or send a request to a real organisation. The preview state progression now matches the backend lifecycle: submitted, acknowledged, coordinating, ready_for_collection and closed. A coordinator must start coordination before recording that the request is ready for collection. No automatic expiry timer is enabled while partner policy remains unconfirmed.


### 5. Event publication

Publish committed outbox events to the healthcare Kafka topic. Test restart and duplicate delivery with fictional records. Add a notification adapter that records simulated delivery attempts without contacting anyone. Keep staff acknowledgment as an explicit action.

### 6. Review and handoff

Run the acceptance checks, record results and known limitations, and document recovery steps. Review the workflow with the intended partner before changing the scope. No live patient data, calls or partner deployment are authorised by this plan.

## Dependencies and decisions

Identity provider, deployment environment, physical database boundaries, Kafka deployment and retention remain architecture decisions. Partner review is needed for cancellation, expiry, assignment and collection semantics. Do not silently choose these policies in code.

## Completion evidence

Each step should include a small change set, tests or reproducible checks, and a short handoff note. Mark unimplemented or unverified behaviour clearly. The first backend milestone is complete only when a fictional request can be submitted, acknowledged and followed through its lifecycle with durable history and event publication.

## Related documents

- [Domain model](DOMAIN_MODEL.md)
- [Relational model](RELATIONAL_MODEL.md)
- [API contract](API_CONTRACT.md)
- [Event contract](EVENT_CONTRACT.md)
- [Roadmap](../../ROADMAP.md)
