# Sign-in and session security

Status: provider and HTTP integration requirements. The provider-neutral application session store and its database migration are implemented and tested with fictional identities. No identity provider, login flow, browser cookie, session endpoint or authenticated healthcare route is connected. Keep the patient, coordinator and hospital route factories unmounted.

## Separate sign-in from workspace access

The identity provider proves who signed in. Rakshak maps the verified provider issuer and subject to one local person through `platform.identity_link`. Rakshak then loads the person's current active memberships and available workspaces.

A workspace selection is only a request to use one of the person's memberships. It is not proof of permission. The server must check that membership again before every staff operation. Patient operations use the local person ID from the verified session, never an ID supplied by the browser.

Do not link accounts because two provider accounts share the same email address. Account linking needs a separate process that proves control of both identities and records an auditable link change.

## Session flow

The intended flow is:

1. The browser starts an OpenID Connect Authorization Code flow with PKCE through the selected provider.
2. The server checks the returned state, nonce and PKCE result, then validates the provider response. The exact validation depends on the selected provider and must be implemented using its supported libraries.
3. The server resolves the verified issuer and subject to the local Rakshak person record.
4. Rakshak creates or rotates its own application session and returns an opaque session cookie.
5. Each protected request validates the application session, resolves the local person and loads the currently active memberships.
6. Staff operations recheck the selected organisation or facility membership in PostgreSQL before the route is called.
7. Logout revokes the application session before clearing the cookie.

The current `verifySession(request)` callback is only the boundary for step 5. It expects a verified result containing issuer, subject, session ID and expiry. It does not validate a provider token or create a session itself.

## Provider-neutral application session store

The backend now has an isolated session-store component and migration. It does not provide HTTP login routes or issue browser cookies.

- Session tokens are generated from 32 cryptographically random bytes and encoded as base64url. PostgreSQL stores only the SHA-256 digest, never the raw token.
- A separate 32-byte CSRF token is generated for each session and each rotation. Only its SHA-256 digest is stored; verification checks the active session and compares the digest in constant time.
- A session is bound to the exact local identity-link row that was verified during sign-in. Creation requires that identity link and its person to be active.
- Composite PostgreSQL foreign keys keep each session attached to the same person as its identity link. Replacement-session references and lifecycle events are also constrained to that same person, so an event cannot attribute another person's session to the current account.
- Resolving a session requires the link and person to remain active. It returns the exact issuer and subject values, which the existing identity resolver checks again before creating request context.
- Idle expiry moves forward on valid activity but is capped by the original absolute expiry.
- Rotation locks the existing session row, revokes the old token and creates its replacement in one transaction. The replacement keeps the original absolute expiry; rotation cannot extend the maximum session lifetime.
- Logout revocation, its session lifecycle event and a minimal identity audit-outbox event commit together. The session lifecycle records and audit-outbox rows remain in the identity database. They are not yet copied to a central audit store; implement a separately reviewed relay and retention policy before central ingestion rather than writing directly across databases.
- Idle and absolute lifetimes must be supplied by server configuration. This component does not choose policy values or accept lifetimes from a browser request.

The session manager database role can access only the session tables and the identity fields needed to bind a session to an active login. It cannot read blood requests or update identity links. It cannot read, update or delete session audit events.

The session store, browser-security helpers and rate-limiter component are not wired into the public HTTP server. The browser helpers create and clear host-only cookies, parse the session cookie strictly, resolve it through the session store, and require an exact allowlisted origin plus a valid session-bound CSRF header for state-changing requests. The rate limiter provides an atomic database-backed token bucket with an explicit operation policy and a keyed HMAC of the caller-supplied subject. These are tested primitives, not active middleware. Provider callbacks, session recovery and account-wide revocation remain future work. Keep all authenticated healthcare routes unmounted.

Treat the issuer and subject as exact, case-sensitive identity values. The provider adapter must validate the issuer against the provider's discovered issuer value before returning it. After verification, preserve the issuer, subject and application session ID exactly as returned: do not trim, lowercase, case-fold or URI-normalize them. Resolve a person only from the exact issuer-and-subject pair. Do not substitute email, phone number or display name for this pair.

## Browser cookie requirements

When an application-managed session cookie is selected, use an opaque, cryptographically random value. Do not put a person ID, role, membership ID, medical information or provider access token in the cookie.

The session-cookie helper uses the `__Host-rakshak_session` name with `Secure`, `HttpOnly`, `Path=/`, `SameSite=Lax`, an expiry capped by the session's absolute expiry and no `Domain` attribute. It is intended for HTTPS only. Local HTTP development must use a separate explicit configuration and must never weaken the production cookie settings.

A separate `__Host-rakshak_csrf` cookie carries the random CSRF value so same-origin browser code can copy it into the `X-CSRF-Token` request header. It is deliberately not `HttpOnly`; it is not an authentication credential. It also uses `Secure`, `Path=/`, `SameSite=Lax`, an expiry bounded by the session and no `Domain` attribute. The server validates its value against the hash stored for the current active session.

Store only a one-way hash of the opaque session token in the session store. Never store the raw cookie value. The server should compare hashes using a constant-time comparison where applicable. A session token must be unpredictable and must not be reused after logout or rotation.

## Session lifetime and revocation

The session design must define:

- An absolute expiry and an idle timeout.
- Session rotation after sign-in and after security-sensitive changes.
- Revocation on logout, account recovery, identity-link removal or other account-security events.
- How users and authorized support staff can revoke sessions without exposing the session token.
- How the application behaves when the identity provider or session store is unavailable.
- How expired or revoked sessions are rejected consistently on every protected route.

The current `platform.app_session` table contains a token hash, local person and identity-link references, creation and activity times, idle and absolute expiry, and revocation details. The `platform.session_event` table records creation, rotation and revocation without storing secrets. Keep raw tokens, passwords and provider credentials out of database rows and audit logs. The data-retention period and cleanup procedure remain undecided; do not add automated deletion until retention and legal requirements have been reviewed.

## CSRF and request origin

Cookie authentication requires CSRF protection for state-changing requests. SameSite cookies are defence in depth, not the only protection.

The unmounted browser request guard requires an exact `Origin` value from a configured allowlist and a valid `X-CSRF-Token` bound to the active session for every method other than `GET`, `HEAD` and `OPTIONS`. Missing, opaque, malformed or unexpected origins are rejected. A missing, malformed or invalid CSRF token is rejected. The allowlist accepts origins only, not paths, wildcards or credentials. Restrict CORS to the known application origin; do not use wildcard origins with credentials.

GET requests must not change request status, create assignments, revoke sessions or perform another state-changing operation. Logout should use a state-changing method with the same protections.

## Provider response validation

The provider adapter must validate the rules for the selected protocol and provider. At minimum, document and test issuer, audience, signature, expiry, not-before, nonce and authorization state validation. Use the provider's published keys and supported libraries; do not write custom cryptographic token validation.

For opaque provider tokens, use the provider's supported validation or introspection process. Do not assume that decoding a JWT is the same as verifying it. Do not accept an identity or person ID from browser headers or request bodies.

## Abuse and audit controls

The backend now has an unmounted `createRateLimiter` component and migration 007. Each call requires a configured operation name and subject, such as a login source address or an account identifier. The component combines both values with a server-held HMAC secret; PostgreSQL stores only the 32-byte keyed digest and token-bucket state. It does not store the raw address, email or account identifier.

The database function atomically consumes a token from a bucket with a configured capacity and refill interval. Capacity refills gradually rather than resetting at a fixed-window boundary. A policy change refills under the previous stored policy up to the transaction time, then applies the new capacity and refill interval without resetting the bucket. Expired buckets are pruned in small batches by the function. The runtime rate-limit role can execute the function but cannot read or directly change the bucket table; a separate non-login owner role has the narrow table permissions required by the security-definer function.

Rate-limit thresholds are deployment policy, not application constants. Supply an explicit policy for each operation; the component does not choose production thresholds. Use separate operations for separate controls, such as per-source and per-account login buckets. Subjects must be derived consistently with the authentication rules. Only use a client address from the socket peer or a specifically configured trusted proxy chain; never trust arbitrary forwarded-address headers. Account identifiers should be prepared consistently with the eventual sign-in semantics before they are passed to the component.

The HMAC secret must be at least 32 bytes, held outside the repository and shared by all application instances that must share counters. Secret rotation changes bucket keys and therefore starts new buckets; coordinate rotation with the policy owner. Database failures propagate from the component. Callers must fail closed for protected sign-in, recovery and session actions when the rate-limit database is unavailable; they must not silently allow the request.

The component returns the allow/deny decision, remaining whole tokens and retry timing. The future HTTP layer must translate denials into a generic response and an appropriate `Retry-After` header without disclosing account existence. The component is not yet wired to login, callback, account-linking, session-refresh or recovery routes.

Add security events for sign-in success/failure, session creation, rotation, revocation, account linking and denied membership access.

Audit records must use local references and correlation IDs. Never record passwords, cookie values, bearer tokens, provider refresh tokens, CSRF secrets, raw rate-limit subjects or full identity assertions.

## Central audit boundary

The identity database records session creation, rotation and revocation in `platform.session_event`, with selected security events also inserted into `audit_outbox.event` in the same source transaction. This is identity-owned history and source-side delivery groundwork, not a complete cross-domain audit service. Central audit ingestion is not implemented. Extend the approved event contract and add a reviewed relay before exporting these records. Do not write session changes directly into another domain's database.

## Required tests before mounting routes

- Missing, malformed, expired, revoked and invalidated sessions are rejected.
- Wrong issuer, audience, signature, nonce, state or PKCE result is rejected by the provider adapter.
- An account with no local identity link is not silently created or linked.

- A locally suspended person is denied even if the external identity provider still accepts the credentials.
- A revoked external identity link is denied without disabling other active links belonging to the same person.
- The identity-resolver database role can read the two local access states but cannot modify them.
- Unknown, revoked and suspended local identities receive the same generic external error response.
- A person cannot choose another person's ID or another organisation's membership through request fields.
- A membership revoked after the session was created is denied on the next staff operation.
- A session token is rotated and the previous token is rejected.
- Logout revokes the session, including on another application instance.
- Duplicate, malformed and oversized session cookies are rejected; only the exact host-only session-cookie name is accepted.
- Session and CSRF cookie attributes include the required host-only scope, secure transport and expiry bounds.
- Missing, opaque, malformed and unexpected origins are rejected for browser writes.
- Missing, malformed, incorrect or expired-session CSRF tokens are rejected; safe read-only methods do not require a CSRF token.
- Rate-limit buckets use HMAC keys and do not store raw account identifiers or source addresses.
- Concurrent requests share one atomic token bucket; policy changes do not reset an existing bucket.
- Database unavailability fails closed for protected authentication and recovery actions.
- Login, callback, refresh, recovery and account-linking endpoints are covered by future HTTP integration tests for their explicit deployment policies.
- No route becomes reachable through the public preview server before these checks pass.

The identity resolver, route-context builder, authenticated-route composition adapter, provider-neutral application session store, unmounted browser cookie/request-security helpers and unmounted database rate-limiter component are implemented and tested with fictional data. The provider adapter, login/logout HTTP endpoints, wiring into the HTTP server, configured production rate-limit policies, session recovery and deployed login configuration are not implemented. This file describes the work still required; it is not evidence that sign-in is ready.
