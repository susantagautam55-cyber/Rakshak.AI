# Healthcare backend foundation

This directory contains the first implementation pieces for the healthcare workflow. It is not a running API or a live healthcare service. Use fictional data only.

## Run the lifecycle tests

From this directory, with Node.js 20 or later installed:

```sh
npm test
```

The lifecycle module proposes state changes in memory. It does not persist them or check actor permissions. Database concurrency and transaction handling must be implemented separately.

## Database files

The SQL files in `migrations` describe the proposed PostgreSQL foundation. Apply them in filename order to an empty, isolated development database after reviewing the schema. A migration runner is available for isolated development. There is no rollback procedure. Do not apply these files to a shared or production database.

## Remaining work

- Complete the staff-side request transition and assignment operations.
- Connect patient and coordinator views to the backend after the identity and organisation-membership context is available.
- Implement outbox publication to Kafka and a simulated notification consumer.
- Verify PostgreSQL constraints, concurrent transitions, pagination and recovery using an isolated database.
- Run the acceptance plan against the integrated system and record results.
- Resolve partner, deployment and operating procedures before any live use.

See the [implementation plan](../IMPLEMENTATION_PLAN.md), [acceptance plan](../ACCEPTANCE_PLAN.md) and [relational model](../RELATIONAL_MODEL.md).

## Current implementation

The request operations accept a PostgreSQL-compatible pool supplied by the caller. Submission writes the request, initial history and outbox event together. Transition updates lock the request row and compare the expected version. The caller must supply a valid actor and apply the agreed workflow rules before invoking these operations. Organisation eligibility, assignment validation and actor permissions are not implemented here. Do not expose these functions as a live service.

The publication adapter accepts a publish callback. A failure can cause previously sent events in the same batch to be sent again after rollback. Consumers must deduplicate using the event identifier. Kafka wiring, consumer persistence and notification delivery are not implemented.

The fictional fixture file assumes an empty database with all numbered schema migrations applied. It is not a reset script. The transaction tests use a fake pool and do not establish PostgreSQL behaviour.

## Next verification

Run the Node tests, then apply migrations and fixtures to an isolated PostgreSQL instance. Verify duplicate submissions, concurrent transitions and rollback with real database transactions. Record the results before adding the HTTP interface. Review event ordering, correlation identifiers and publication retry behaviour before connecting Kafka.

## Request and publication tests

The request tests use a scripted pool to check submission, repeated submission, conflicting keys, rollback and version conflicts. The publisher tests check the event envelope, empty batches and failure after an earlier event was sent.

These tests do not replace PostgreSQL integration tests. They do not verify database constraints, concurrent workers or actual message delivery. A successful publish callback is not confirmation that a staff member has seen a request.

Run all tests from this directory with `npm test`.

## Notification planning

The notification planner maps supported blood request events to in-app notification purposes. A caller must supply the intended recipient; recipient selection is not implemented here.

The store writes a planned attempt using the existing notification table. The unique event, recipient, channel and purpose combination prevents duplicate plans. A duplicate returns `created: false`. This does not send a notification or acknowledge a request.

The planner and store have unit tests using a fake pool. Real PostgreSQL constraint and concurrency tests remain pending. No SMS, calls, push delivery or live notification service is connected.

Next work: resolve recipients from the workflow, implement delivery state and staff acknowledgment separately, and verify the complete flow in an isolated database.

## Recording notification outcomes

The outcome recorder changes a planned attempt to sent or failed. Repeating the same outcome is a no-op; a conflicting terminal outcome is rejected. It uses a row lock and transaction, but has only been tested with a fake pool.

This is not a delivery adapter. No notification is actually sent by this module. A sent outcome does not mean that a person read or acknowledged the request. Recipient selection, retries, acknowledgment and integrated database testing remain pending.

## Notification read receipts

The read receipt records the first time a sent in-app notification is marked read. Repeated calls return the original timestamp. A notification must match the supplied recipient and have a sent outcome.

A read receipt is not a blood request acknowledgment. The request status must still be changed through the separate workflow. The caller must establish the recipient identity before invoking this operation. No HTTP endpoint is available yet.

Migration 003 adds the read receipt table. Apply it after migrations 001 and 002 in an isolated development database. The read receipt tests use a fake pool; database integration testing is still pending.

## Membership authorisation boundary

The backend now includes a database-backed membership authoriser for organisation and facility access. It checks that the selected membership belongs to the person supplied by the trusted server-side caller, belongs to the requested organisation or facility, has an allowed role, is active, is within its validity dates, and belongs to an active organisation and (for facility access) an active facility.

The coordinator and hospital route factories require this authoriser and call it before reading queue data or recording a transition. The coordinator transition actor is taken from the verified membership result, not from a request body. A missing or unrelated membership is denied before the domain service is called.

The numbered schema migrations do not create runtime database roles, table-level grants or row-level security policies. Those controls live in the separate security bootstrap file. The membership authoriser is an application-layer check, not a substitute for database least-privilege controls.

The `principal.personId` passed to a route must come from a future verified server-side identity session. It must never be copied from a browser-supplied person ID, URL, query parameter or request body. The selected membership and organisation or facility context must also be resolved by the server. The authoriser does not authenticate a person, validate an identity-provider token, create sessions or decide professional licensing.

These route factories remain unmounted. The identity and route-context modules now define the server-side contract, but no identity provider, session-verification adapter, login/session system or HTTP composition is connected yet. Membership rules have unit tests and isolated PostgreSQL integration coverage for active, revoked, expired and cross-organisation memberships. The resolver and route-context builder have isolated PostgreSQL integration coverage with fictional verified-session results. End-to-end tests with a real provider session and HTTP adapter are still required before the routes can be considered for integration. Do not expose the factories through an HTTP listener until that work is implemented and reviewed.

The session and browser security requirements are recorded in the
[sign-in and session security design](../SESSION_SECURITY.md). Use that design
before implementing the provider adapter, application session store or HTTP
login endpoints. Those pieces are not yet connected.

## Identity resolution and trusted route contexts

The backend now has an identity-context resolver and a route-context builder. The resolver accepts a session-verification adapter supplied by the application composition layer. That adapter receives the incoming server request and must verify the actual session before returning its issuer, subject, session ID and expiry. The resolver rejects missing, malformed and expired session results. It does not decode or trust a token supplied in the request body.

The verified issuer and subject are matched to one local `platform.identity_link` record. The link uses the database's unique issuer-and-subject constraint; email addresses are not used as identity keys. The resolver accepts only an active identity link that belongs to a person whose local `access_status` is `active`. A revoked identity link or suspended person is rejected before membership lookup. The resolver then reads active, in-date memberships for the matched local person using a transaction-local person context. It returns the person's available workspaces, including patient services, and the active organisation and facility memberships associated with that person.

The `rakshak_identity_resolver` role is a separate non-login permission group. It can read only the identity-link fields and person access-state fields needed for issuer/subject resolution and inherits the limited membership-reader permissions. It cannot read blood requests, and it cannot change either access state. Its future login credential must be separate from patient, coordinator, hospital and publisher credentials. A privileged account-management process may later suspend a person or revoke one login link; no such API or admin interface is exposed in this milestone.

The resolver returns a frozen principal object registered as verified inside the running application process. The route-context builder rejects a manually constructed principal. For coordinator or hospital access, it first checks that the selected membership appears in the resolved identity's active membership list, then calls the database-backed membership authoriser again. This second check matters because a membership may be revoked after the initial identity resolution. Patient context is derived only from the verified principal's local person ID.

The session-verification adapter is not implemented yet. No identity provider has been selected, no login or session cookie is configured, and no credentials are provisioned. The adapter must validate the provider's signature, issuer, audience, expiry and not-before values, and must enforce the application's session revocation and rotation rules. The current code only defines the server-side contract around that adapter. Account linking and recovery also need a reviewed ownership-verification process.

Before mounting any patient or staff route, the HTTP application still needs a real verifier, a secure session lifecycle, CSRF protection for cookie-authenticated state changes, origin checks, rate limits and tests that prove browser-supplied person or organisation IDs cannot override the verified context. The current public server remains public-content and fictional-preview only.

The authenticated route adapter also exposes a minimal `me(request)`
operation for the future `GET /api/v1/me` endpoint. It returns the local
person ID, active memberships, associated facilities and available workspace
types. It deliberately omits the external issuer, subject, session ID and
session token. This is an adapter operation, not a mounted HTTP endpoint.

## Authenticated route composition

The `createAuthenticatedBloodRoutes` module composes the identity resolver,
route-context builder and existing patient, coordinator and hospital route
factories. For protected patient and staff calls it resolves the incoming
request's verified session, builds the appropriate server-side context, and
only then calls the route factory. The client cannot supply the principal or
replace its person ID. The separate `directory` method keeps active facility
and blood-service directory reads public without requiring a patient session.

The adapter forwards only the allowed patient submission fields
(`submissionKey`, `hospitalFacilityId` and `receivingOrganisationId`) and
coordinator transition fields (`expectedVersion`, `nextStatus` and
`reason`). Client-supplied person, membership and actor fields are discarded.
Coordinator and hospital workspace selections are passed separately and
revalidated by the route-context builder and membership authoriser. The
hospital adapter does not forward a request body.

This composition module is not mounted on the local public server and is not
an HTTP listener. The real session-verification adapter, request parsing,
cookie controls, CSRF checks, origin validation, rate limits and deployment
configuration still need to be implemented before these functions are wired
into an application server.

## Database runtime roles and row access

The separate `security/001_runtime_roles.sql` file creates non-login PostgreSQL permission roles. It is a database bootstrap script, not an application migration. Run it after the numbered migrations using a database administrator or deployment operator with the required role and object privileges. It is scoped to the database to which the operator connects, while PostgreSQL role names themselves exist at the cluster level.

The current roles are:

- `rakshak_identity_resolver`: resolves a verified external issuer and subject to one local person, then reads only that person's active memberships and associated workspace information.
- `rakshak_patient_blood`: patient blood-request operations, limited to the person context set for the current transaction.
- `rakshak_coordinator_blood`: coordinator queue reads and request transitions within the selected receiving organisation.
- `rakshak_hospital_blood_reader`: read-only blood-request history within the selected facility.
- `rakshak_public_content_reader`: published news and notices only.
- `rakshak_outbox_publisher`: has no direct access to the outbox table. It can execute `outbox.claim_pending(limit)` to claim pending events inside the current transaction and `outbox.mark_published(event_id)` to mark one event as published.
- `rakshak_outbox_owner`: a non-login function-owner role with only the outbox event projection and publication timestamp privileges required by the two functions. It has `BYPASSRLS` solely for those fixed-purpose functions and must never be granted to an application login.
- `rakshak_membership_reader`: shared, limited membership lookup privileges inherited by the patient, coordinator and hospital roles.

These roles are `NOLOGIN`. They are permission groups, not connection accounts. Deployment must create separate login identities for the relevant application processes and grant each login only its required group role. Do not give a runtime process the database owner, migration, superuser, `CREATEROLE` or `BYPASSRLS` privileges. Do not share one login across patient, coordinator, hospital, public-content and publisher processes.

The bootstrap script revokes default public access to the healthcare schemas, grants only the listed schema and column permissions, and enables row-level security on membership, blood requests, blood transitions, outbox events and public content. Hospital and coordinator roles cannot select the patient person identifier. The hospital role cannot change request state. The publisher has no direct table privileges. Its two security-definer functions are owned by the isolated outbox owner role: `claim_pending(limit)` returns and locks a bounded set of unpublished events for the current transaction, and `mark_published(event_id)` stamps an event only while it remains pending. The owner role has only the outbox columns required by those functions.

The services use `createRequestContextPool` to set a transaction-local person, organisation or facility context. PostgreSQL row policies use that value to scope the rows visible to the role. The context must be built from a verified server-side identity and approved membership. Never populate it from a browser-supplied person ID, organisation ID or facility ID. The current route factories remain unmounted until a trusted identity/session layer is available.

The database owner and superusers can bypass ordinary row policies. The isolated `rakshak_outbox_owner` role also has `BYPASSRLS`, but is `NOLOGIN`, is not granted to runtime roles, and receives only the privileges needed by the publication function. Its security-definer function uses a fixed `search_path` and accepts only an event ID. Runtime logins must not own tables or have bypass privileges. The bootstrap file grants access to the current allowlist only. When a migration adds tables or columns, review and update the role script and authorization tests explicitly; new privileges must not be assumed.

The PostgreSQL integration test applies the role script to a disposable database and exercises the patient, coordinator, hospital, public-content and publisher roles. It verifies row scoping, column restrictions, denied direct publisher updates and the restricted publication function. The test account needs permission to create and drop an isolated database and to create database roles. This test does not mean the roles have been installed in a deployed environment.

## Staff queue read model

The queue reader returns requests for a supplied receiving organisation, newest first. It uses a bounded page size and a cursor containing the exact database timestamp and request ID. The timestamp is kept as text to preserve PostgreSQL precision across pages. The query includes the requesting facility name and does not select the patient's person ID.

The `createHospitalBloodService` uses facility-scoped list and detail readers for the hospital's outgoing requests. It includes the receiving blood-service name and transition history, without patient identity fields. The unmounted `createHospitalBloodRouter` factory maps the read endpoints and requires the database-backed membership authoriser to verify the caller's active hospital membership for the selected facility. The identity resolver and route-context builder now define how a trusted facility context is created, but the real session verifier and HTTP server integration are not connected.

The createBloodCoordinatorService wraps the organisation-scoped queue reader and request detail query. Detail includes the request's transition history. Its transition operation locks the request within the supplied receiving organisation, checks the expected version and allowed next state, then writes the request update, transition history and outbox event in one transaction. The unmounted `createCoordinatorBloodRouter` factory maps queue, detail and transition requests to this service. It requires the database-backed membership authoriser to verify the caller's active coordinator membership for the selected organisation. The route factory still does not authenticate staff itself; it relies on the identity resolver and route-context builder for trusted context and remains unmounted until a real session verifier and HTTP integration are connected. The service tests use fake pools; PostgreSQL pagination and concurrent changes still need integration testing.

## Request history and detail

Patient history uses the same bounded cursor approach as the organisation queue. Patient and organisation detail queries return a matching request or null. The transition history reader returns ordered status summaries.

These are internal read models. The caller must establish the current person and organisation context before using them. The history reader must only be called after the request has been resolved in that context. The patient route factory exists but is not mounted on the public server. The coordinator route factory exists but is also unmounted. The hospital blood service is read-only, and its route factory is not mounted.

The tests use fake pools. PostgreSQL pagination, timestamp handling and the full request workflow still need integration testing.

## Directory and inbox

The directory queries return active hospital facilities and active blood service organisations. The inbox query returns the latest sent in-app notifications for a supplied person, with read timestamps where available.

The inbox currently returns a bounded recent list, not a complete paginated history. These queries are not HTTP endpoints. A caller must establish the current person before requesting their inbox. No notification delivery or staff acknowledgment is implied by a directory or inbox result.

Directory and inbox tests use a fake pool. Database integration testing remains pending.

## Workspace menu model

The workspace model maps supplied membership records to workspace entries and always includes patient services. It maps coordinator, doctor, hospital staff, ambulance driver and pharmacy staff memberships to blood coordination, doctor, hospital, ambulance and pharmacy workspaces. Separate active memberships remain separate when they belong to different organisations.

This is a presentation model, not an access decision. The caller must supply the current person's eligible memberships after the identity and membership process has established them. The model does not load accounts, verify membership approval, authenticate a person or authorize a request. Role names remain subject to partner review.

The root landing page now loads its sample account workspaces from GET /api/public/workspace-preview/:profile. The endpoint creates a fixed fictional membership example, passes it through workspaceList and returns only workspace types. The browser uses those types to populate the active-workspace selector and display the sample menu. This keeps the preview's role mapping aligned with the backend model.

The sample memberships are not real identity or organisation records. The endpoint is public and does not authenticate a person, look up an account, verify a real membership or grant access. The signed-in shell and identity integration remain unimplemented. The preview requires the local public server; serving the HTML files without that API shows an unavailable state.

The workspace unit tests cover the supported role mappings, inactive and unknown roles, multiple workspaces and separate organisation memberships. The preview module and HTTP route tests use fictional profiles and do not verify live identity or membership state.

## Public news and notices

Migration 004 adds a public content table with separate news and notice categories. The reader returns published entries within their publication window. Draft, archived, future and expired entries are not included.

Fixture 002 contains fictional public content for local development. Apply it after migration 004. The reader is not yet connected to the public landing page. Content editing and the publication approval process remain undecided.

The public content tests use a fake pool. Verify publication windows against PostgreSQL before connecting the reader to an API.

The public detail reader retrieves one news or notice entry by kind and ID using the same publication window as the list. It returns null when no matching published entry is available. The detail reader is not an HTTP route. Tests cover the query parameters and missing entries using a fake pool.

## Migration runner

The internal applyMigrations(pool) function applies the five listed SQL migrations in one transaction. It records file checksums and rejects changed or out-of-order migration history. A PostgreSQL transaction lock serializes calls using the same lock key.

The caller supplies the pool. There is no command that connects to a database automatically. Run this only against an isolated development database after reviewing the migrations. Existing databases created by manually applying SQL do not have migration history and are not supported by this runner.

When adding a migration, append its filename to the manifest in src/storage/migrations.js. Do not edit an already applied migration. The runner does not load fictional fixtures or provide a reset operation.

The migration tests use a fake pool. Real PostgreSQL execution, rollback and concurrent execution remain unverified.

## PostgreSQL integration test

Install the backend dependencies with npm install. Run npm test for the unit tests. The PostgreSQL test is skipped unless RAKSHAK_TEST_POSTGRES_URL is set.

For integration testing, set RAKSHAK_TEST_POSTGRES_URL to a PostgreSQL connection URL for an isolated local test server. The test account must be able to create and drop databases. The test creates a randomly named database, applies migrations and fictional fixtures, checks public content, concurrent submissions and competing transitions, then drops that database. Never use a shared or production server.

Run npm run test:integration with the variable set. GitHub Actions now runs this test against a disposable PostgreSQL 16 service. The test creates its own random database, applies the schema and security bootstrap, then drops the database. If a local process is interrupted, a temporary rakshak_test_ database may remain and require manual cleanup.

This test does not cover the HTTP interface, real notification delivery, Kafka or all acceptance cases. Those remain separate work.

## Local public content API

The public API is a separate local development server for published news and notices only. It does not provide patient, staff or blood request endpoints.

After installing dependencies and preparing an isolated development database with the migrations and fictional fixtures, set RAKSHAK_PUBLIC_DATABASE_URL to its PostgreSQL connection URL. Then run:

```sh
npm run start:public
```

The server listens on 127.0.0.1:3002 by default. Set PORT to change the port.

Available routes:

- GET /api/public/news
- GET /api/public/notices
- GET /api/public/news/:id
- GET /api/public/notices/:id

List routes accept an optional limit from 1 to 100. Detail routes return 404 for missing or unpublished entries. Invalid input returns 400. Database errors return a generic 500 response.

The HTTP tests use a fake pool and a local temporary server. The API has not been tested against PostgreSQL or connected to the existing landing page. This server is not intended for public deployment.

## Landing page updates

The local public server now serves the existing root landing page and its main assets alongside the public content API. Open http://127.0.0.1:3002 after starting the server. News and notices load from the same origin. Selecting an entry opens its full text. Empty and unavailable states are shown separately.

The local server also serves an explicit allowlist of existing healthcare POV pages and the static assets those pages require. The landing page's workspace preview loads fictional workspace types from GET /api/public/workspace-preview/:profile and provides links to the existing patient, doctor, hospital, ambulance, blood coordination and pharmacy previews. These pages remain separate prototypes; they do not share a signed-in session or provide live services.

The allowlist is intentional. It does not expose arbitrary repository files. The workspace selector is a presentation preview only. The API response is built from fixed fictional memberships and must not be used as an identity or authorization source. The static site alone has no database API, so news and notices display an unavailable message unless the local server is running.

The landing page and HTTP tests have been added but have not been executed in this environment. Verify the complete flow with the isolated PostgreSQL setup before relying on it.

## Patient blood-request operations

The patient service combines the active facility and blood-service directory, request submission, patient history and patient request detail. A new request is written with its initial transition and outbox event in one transaction. The submit operation verifies that the selected facility and receiving blood service are active. An identical retry returns the existing request; a repeated key with different selections is rejected.

The patient route factory supports the directory, submission, history and detail routes described in the API contract. It receives a person context from its caller. The identity resolver and route-context builder now define how that context will be created from a verified session, but the actual session-verification adapter and HTTP composition are not connected. The route is not mounted on the public content server. Do not connect it to an HTTP listener until the selected identity provider and session controls are implemented and reviewed.

The request body is deliberately small: submission key, hospital facility ID and receiving blood-service organisation ID. The current workflow assumes the patient has obtained the hospital request slip and will present it to staff for in-person review. The slip is not uploaded or processed. The API does not collect blood group, units, diagnoses, patient name, phone number or other medical details.

The service and route tests use fake pools or stub services. They do not establish PostgreSQL integration or authenticated end-to-end behavior. The route factory is an application boundary ready for later integration, not a live patient submission API.



## Existing healthcare POV pages

The local development server serves the existing healthcare hub, patient, doctor, hospital, ambulance, pharmacy and blood-coordination pages under their repository paths. Their current styles and browser scripts are served through a fixed file allowlist. The shared workspace preview links to these existing pages rather than creating duplicate role interfaces.

These pages are still independent synthetic previews. They do not share a real account session, and the public workspace preview does not verify a person or organisation. The local static server does not mount the patient blood-request API. The existing preview pages must not be presented as live clinical or blood services.

The public server tests check that the listed pages and required assets are available. They use a fake database pool and do not verify a browser session, PostgreSQL connectivity or real account access.
