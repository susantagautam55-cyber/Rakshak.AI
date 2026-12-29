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
- Logout revocation and its audit event commit together. Session lifecycle events are append-only for the runtime session role.
- Idle and absolute lifetimes must be supplied by server configuration. This component does not choose policy values or accept lifetimes from a browser request.

The session manager database role can access only the session tables and the identity fields needed to bind a session to an active login. It cannot read blood requests or update identity links. It cannot read, update or delete session audit events.

The session store and browser-security helpers are not wired into the public HTTP server. The helpers create and clear the host-only cookies, parse the session cookie strictly, resolve it through the session store, and require an exact allowlisted origin plus a valid session-bound CSRF header for state-changing requests. These are tested primitives, not active middleware. Rate limiting, provider callbacks, session recovery and account-wide revocation remain future work. Keep all authenticated healthcare routes unmounted.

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

Before enabling sign-in, add rate limits to login, callback, account-linking, session refresh and recovery operations. Return generic authentication errors and do not reveal whether an email, subject or local person record exists. Add security events for sign-in success/failure, session creation, rotation, revocation, account linking and denied membership access.

Audit records must use local references and correlation IDs. Never record passwords, cookie values, bearer tokens, provider refresh tokens, CSRF secrets or full identity assertions.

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
- Login, callback, refresh, recovery and account-linking endpoints have rate-limit tests.
- No route becomes reachable through the public preview server before these checks pass.

The identity resolver, route-context builder, authenticated-route composition adapter, provider-neutral application session store and unmounted browser cookie/request-security helpers are implemented and tested with fictional sessions. The provider adapter, login/logout HTTP endpoints, wiring into the HTTP server, rate limiting, session recovery and deployed login configuration are not implemented. This file describes the work still required; it is not evidence that sign-in is ready.
