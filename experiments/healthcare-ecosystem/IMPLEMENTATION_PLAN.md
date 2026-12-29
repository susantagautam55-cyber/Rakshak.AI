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

The first patient operation layer is now present: active facility and blood-service directory reads, transactional request submission, patient-scoped request history and detail, and a route factory for these operations. New submissions check that both selected directory records remain active and that the receiving organisation is a blood service. The route factory receives a person context from its caller; it is not a sign-in implementation and is not mounted on the public server. Staff membership checks and the staff-facing route layer remain pending. The coordinator service now provides an organisation-scoped request queue and detail with transition history. It includes the requesting facility name but omits the patient person ID from the coordinator response. It can also record an allowed workflow transition within the supplied receiving organisation, using a row lock, expected version, transition history and outbox event in one transaction. An unmounted `createCoordinatorBloodRouter` factory now maps organisation queue, detail and transition requests to that service. The factory accepts person and organisation context from its caller but does not establish or verify that context. It remains unmounted until the signed-in application can provide verified organisation membership and action permissions.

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
the route context. The identity resolver has its own restricted non-login
database role. It now checks the local person's `access_status` and the
selected identity link's `status` before loading memberships. A suspended
person or revoked login link is denied, and this role can read but not modify
those status fields. No account-administration endpoint is included.

An authenticated-route composition adapter now calls the identity resolver,
builds the route context and only then invokes the existing patient,
coordinator or hospital route factory. It forwards only approved patient
submission and coordinator transition fields; person, membership and actor
fields supplied in request bodies are removed. The adapter also defines a minimal account summary for the future `GET /api/v1/me` endpoint, returning local memberships and workspaces without external identity or session identifiers. This method is not mounted as an HTTP endpoint yet.

This is not a sign-in implementation. No identity provider, token/session
verifier, login or logout endpoint, cookie, session revocation store or
account-linking process has been selected. Before routes are mounted, implement
the real session adapter and review cookie security, CSRF, origin validation,
session rotation, revocation, rate limits and account recovery. Keep the route
factories unmounted until that integration is complete and tested.

Before wiring the authenticated-route adapter into the HTTP server,
complete the provider and session design in
[Sign-in and session security](SESSION_SECURITY.md). Do not create a login
cookie, session table or provider integration until that design has been
reviewed and the identity provider has been selected.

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
external identity-link revocation are now checked by the resolver. The resolver
role is read-only for both states; any future management endpoint must add
reviewed operator permissions and an audit event before it is enabled. The
current blood workflow remains self-request only. Keep all examples fictional.

### 4. API and interface

Implement the agreed API contract and connect the existing healthcare interface to it. Preserve the general landing page and show role-specific features after identity and membership are established. Avoid a second copy of the interface. Show pending, empty, conflict and failure states.

The shared landing page now links to the existing role pages through a fictional workspace selector. The patient page groups the current blood-coordination and appointment/refill sample workflows in one place. This is navigation only: it does not create a signed-in session or connect the patient blood-request API. The remaining interface work is to integrate the patient directory, submission and request-history operations after server-side identity is available, then build the staff queue against verified organisation membership.

The hospital workspace preview now shows a fictional facility summary, a sample list of outgoing blood-coordination requests, request timelines and facility-readiness items. Its status filters run locally in the browser. The records are static examples; this page does not read from the backend, identify a real facility, show patient information or perform hospital operations. The next connected staff workflow still depends on an agreed hospital process and verified organisation membership. The backend now also has an internal, read-only hospital blood service that lists outgoing requests by facility and returns facility-scoped detail with transition history and receiving blood-service names. An unmounted hospital route factory maps the read endpoints but relies on its caller to supply a facility context derived from verified membership.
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
