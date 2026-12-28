# Identity provider evaluation

Last reviewed: 28 December 2026

Status: evaluation only. No identity provider has been selected or deployed for Rakshak. Do not create production accounts or store real patient information during this evaluation.

## 1. What the provider must do

Rakshak needs an identity provider for human sign-in and account lifecycle. It does not need the identity provider to own every application permission.

The selected provider must support:

- OpenID Connect Authorization Code flow with PKCE.
- Secure browser integration with a backend-for-frontend session pattern.
- Account creation, email or contact verification, recovery, disablement and session termination.
- Multi-factor authentication for staff and administrators.
- A documented method for protecting administrative access.
- Export, backup, restore and upgrade procedures.
- Security advisories and a realistic patching process.
- Self-hosting or a clear path to move identity data and clients to another provider.
- A license that the project can understand and comply with.

Rakshak must still own the application person record, organisation memberships, professional verification, patient relationships, permissions and audit history. An identity provider group or role claim must not automatically grant hospital or blood-service access.

## 2. Candidates

| Candidate | Open-source licence and model | Self-hosting and resource notes | Rakshak fit |
| --- | --- | --- | --- |
| Keycloak | Apache License 2.0 | Java/JVM service. Keycloak's sizing guide reports a starting base memory figure of about 1,250 MB per pod with realm caches and 10,000 cached sessions. This is a sizing reference, not a minimum or a prediction for Rakshak. | Mature OIDC option and useful comparison baseline. Likely to be the heaviest of these options for a small local development machine. |
| authentik | Main open-source code is MIT-licensed; its enterprise directory has a separate enterprise licence. | Official Docker Compose guide specifies at least 2 CPU cores and 2 GB host RAM for a test or small deployment. It uses a server, worker and PostgreSQL; Redis was removed from the standard dependency set in the 2025.10 release. | Strong self-hosted candidate with a clear OIDC role. Check which features are OSS versus enterprise before relying on them. |
| ZITADEL | AGPL-3.0-only for the main repository, with stated exceptions for specific client, protocol and documentation paths. | Documentation states 1 CPU and 512 MB RAM can be sufficient for a test environment, while its Docker Compose quickstart asks for a host with at least 2 GB RAM. PostgreSQL is required; Redis is optional. Current self-hosting requirements list PostgreSQL 14–18. | Promising resource profile for an isolated proof of concept. The AGPL licence requires a deliberate compliance review before adoption. |
| Ory Kratos | Apache License 2.0 for the open-source repository. | Self-hostable identity management, but it is an API-first identity component. A complete OAuth2/OIDC setup may require another component such as Ory Hydra. Ory's own description places B2B organisations, multi-tenancy and several other features in its enterprise offering. | Do not treat Kratos alone as a drop-in OIDC provider for this project. It would increase the number of identity components and needs a feature/licence review. |

The resource figures above come from each project's current official documentation. Actual consumption depends on version, user load, database, enabled features, logging and deployment. They must be measured in a small proof of concept rather than treated as guaranteed runtime usage.

## 3. Provisional recommendation

Evaluate **ZITADEL and authentik first**, with **Keycloak as the mature Apache-licensed comparison**.

This is not a final selection:

- ZITADEL should be tested for setup complexity, PostgreSQL operation, OIDC integration, account lifecycle, staff MFA and backup/restore. Do not adopt it until the AGPL-3.0-only implications have been reviewed.
- authentik should be tested for the same flows, with particular attention to the separation between MIT open-source features and enterprise-only features.
- Keycloak remains a valid option if the team prefers its ecosystem and accepts the additional runtime footprint.

Ory Kratos is not on the first proof-of-concept shortlist because the project would need to evaluate its surrounding OAuth2/OIDC components and enterprise feature boundaries as well.

Do not choose an identity product based on a free tier alone. A hosted free tier may change limits, terms, region availability or pricing. A self-hosted product has no subscription charge in some cases, but still requires hosting, backups, upgrades, incident response and somebody responsible for security.

## 4. Proof-of-concept acceptance checks

Use only fictional people and synthetic organisations. Keep the identity service isolated from the accident-detection and Emergency Core environments.

For each candidate, demonstrate:

1. Browser sign-in through OIDC Authorization Code flow with PKCE.
2. Backend session cookie is Secure, HttpOnly and appropriately SameSite; no long-lived token is stored in browser storage.
3. Logout, session expiry, account disablement and revocation prevent further protected API access.
4. Staff MFA can be required independently of patient sign-in.
5. Password or account recovery does not allow an unauthorised user to take over an account.
6. The backend maps the exact issuer and subject pair to one Rakshak person record.
7. A user with no organisation membership cannot access an organisation queue.
8. Suspending a membership removes the relevant access on the next protected request.
9. An identity-provider administrator cannot silently grant Rakshak clinical or organisation permissions through an arbitrary claim.
10. Database backup and restore, key rotation, upgrade and recovery steps are written down and tested.
11. The stack fits the development machine when run without unrelated heavy containers, and its resource use is recorded.

Passing these checks proves only that the provider can support a synthetic integration. It does not approve real accounts or live healthcare operations.

## 5. Integration boundary after selection

The expected relationship is:

1. The browser redirects to the provider for sign-in.
2. The provider authenticates the user and returns an OIDC response to the Rakshak backend.
3. The backend validates the response and maps the issuer and subject to a Rakshak person.
4. The backend creates its own opaque application session cookie.
5. Each API request resolves the current person, membership, resource relationship, consent and permission from server-side records.
6. The backend records security-relevant account and membership events in Rakshak's audit model.

Do not use the provider's user directory as the healthcare database. Do not use email as the permanent person identifier. Do not treat an ID token as a long-lived browser session or as proof of professional registration.

## 6. Sources

- [Keycloak licence](https://github.com/keycloak/keycloak/blob/main/LICENSE.txt)
- [Keycloak supported configurations](https://www.keycloak.org/server/supported-configurations)
- [Keycloak memory and CPU sizing](https://www.keycloak.org/high-availability/concepts-memory-and-cpu-sizing)
- [authentik licence](https://github.com/goauthentik/authentik/blob/main/LICENSE)
- [authentik Docker Compose requirements](https://docs.goauthentik.io/install-config/install/docker-compose/)
- [authentik architecture](https://docs.goauthentik.io/core/architecture/)
- [authentik 2025.10 release notes](https://docs.goauthentik.io/releases/2025.10/)
- [ZITADEL licensing policy](https://github.com/zitadel/zitadel/blob/main/LICENSING.md)
- [ZITADEL deployment prerequisites](https://zitadel.com/docs/self-hosting/deploy/overview)
- [ZITADEL self-hosting requirements](https://zitadel.com/docs/self-hosting/manage/requirements)
- [Ory Kratos repository and licence](https://github.com/ory/kratos)
- [Ory Kratos self-hosting and feature boundaries](https://www.ory.com/kratos)

Licensing notes are engineering research, not legal advice. Recheck each project's licence and feature entitlements against the exact release and deployment model before adoption.
