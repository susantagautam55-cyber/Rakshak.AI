# Identity provider evaluation

Last reviewed: 29 December 2026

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

## 3. Managed identity-provider candidates

Managed providers avoid running another authentication service on the development machine, but make sign-in, recovery and some account operations dependent on the provider's service and network availability. Published plan limits below were checked on 29 December 2026 and can change. They are not a production approval.

| Candidate | Current published entry plan | Security and operational limits relevant to Rakshak | Initial assessment |
| --- | --- | --- | --- |
| Auth0 | Free B2C plan lists up to 25,000 external active users. Essentials currently starts at $35/month for up to 500 MAUs. | Free does not include Pro MFA factors; Essentials includes Pro MFA. Free account linking and role management are not included. A custom domain on Free requires card verification. | Strong standards-based managed OIDC candidate for a sign-in proof of concept. Do not treat the free plan as meeting staff MFA requirements. Confirm the right tenant region, data processing terms, account recovery controls and exact plan before any real use. |
| Clerk | Hobby is free with a 50,000 monthly retained user limit per application. Pro is shown at $20/month when billed annually. | Hobby has a fixed seven-day session lifetime and one-day application-log retention. Production MFA and custom session lifetime are Pro features. Pro includes one SSO connection. Clerk bills on retained users, not the same MAU measure used by other providers. | Convenient sign-in interface and generous development allowance, but the free tier does not meet the staff MFA requirement and has fixed session behavior. Keep as a comparison candidate, not the default. |
| Supabase Auth | Supabase Free lists 50,000 MAUs, basic MFA and a 500 MB database with shared CPU and 500 MB RAM. Free projects pause after one week of inactivity. | Free does not include automatic backups, point-in-time recovery, platform audit logs, custom domains or advanced phone MFA. Pro currently starts at $25/month and includes daily backups retained for seven days. Supabase Auth now also provides an OAuth 2.1 authorization-server flow with OIDC ID tokens, so it can be evaluated as the identity provider for a Rakshak client. Its separate third-party OIDC feature lets Supabase trust an external provider; do not confuse those two directions. Test the authorization-code/PKCE flow, ID-token validation and backend-for-frontend session exchange against the current server documentation. | Worth a synthetic comparison because basic MFA is included on Free. However, the project-pause behavior, limited audit/backup controls and coupling to the Supabase platform need careful assessment. Do not move Rakshak's PostgreSQL domain data to Supabase just to obtain authentication. |

The current provider pages also show why price alone is not a useful selection rule. Auth0's free tier can be enough to test a basic OIDC exchange, but its Pro MFA factor is not included. Clerk's free tier supports a high retained-user allowance but fixes session lifetime at seven days and reserves production MFA for Pro. Supabase's Free tier includes basic MFA but pauses after a week of inactivity and does not include automatic backups or point-in-time recovery. Review the feature and price page immediately before any purchase or deployment.

### Development and low-connectivity implications

- Do not add another always-running identity stack to routine local development. The existing injected session-verifier boundary and synthetic tests allow domain work to continue without a live provider.
- Run only one provider proof of concept at a time. Record idle and sign-in memory, CPU and disk use while PostgreSQL and the required Kafka tests are running.
- A hosted provider reduces local resource usage but does not remove the network dependency. Users may be unable to sign in, recover an account or complete a fresh MFA challenge when the provider or internet connection is unavailable.
- The backend-for-frontend session may continue to validate an already-issued application session while its own session store is available and the session remains valid. Do not invent an offline login bypass or accept expired sessions to compensate for poor connectivity.
- For the first Nepal workflows, document a manual contact fallback for provider/network outages. The fallback must not reveal patient information to an unverified caller or turn into an alternate unauthenticated login path.
- Before production, verify the provider's data-processing terms, hosting region, backup and deletion behavior, breach notification, support path, account export, MFA policy and contractual exit plan for the actual operator and jurisdictions involved.

## 4. Provisional recommendation

Do not select a provider yet. Compare one managed option with one self-hosted option against the same synthetic acceptance suite.

The current shortlist is:

- **Auth0** as the managed OIDC baseline. It has a clear OIDC integration path, but the currently published Free plan does not include Pro MFA factors. The Essentials tier currently lists Pro MFA and starts at $35/month for up to 500 MAUs.
- **Supabase Auth** as a managed alternative worth testing because its current Free plan includes basic MFA. Test how it can fit the backend-for-frontend session design without moving Rakshak's application data into Supabase, and account for its inactive-project pause and backup/audit limits.
- **ZITADEL** as the first self-hosted proof-of-concept candidate if the AGPL-3.0-only licensing implications are acceptable. Its 1 CPU / 512 MB figure is for a test environment, not a production sizing guarantee; it still requires PostgreSQL and an operated backup/recovery plan.
- **authentik** as the MIT-licensed self-hosted comparison. Its official Docker Compose guidance asks for at least 2 CPU cores and 2 GB RAM for test or small-scale production, which is a meaningful constraint on a small development machine.
- **Keycloak** remains the mature Apache-licensed benchmark, but its JVM footprint makes it a less attractive local first test.

Clerk can remain a secondary managed comparison if its prebuilt interface is valuable, but its current Hobby tier's seven-day session limit and lack of production MFA make it a weaker fit for the first staff-security proof of concept. Ory Kratos is not on the first shortlist because the project would need to evaluate the additional OAuth2/OIDC components and feature boundaries.

The first proof of concept should compare Auth0 and Supabase Auth for managed integration, then compare ZITADEL only if self-hosting and licence review remain worthwhile. Do not run all providers at once. The existing provider-neutral resolver must remain the application boundary, and no provider role or group claim may grant Rakshak organisation permissions.

This is still not a final selection. Free-plan limits, feature entitlements, regional availability and prices can change. A self-hosted product still requires hosting, backups, upgrades, incident response and an operator. A managed product still requires review of data location, terms, recovery, outage behavior and exit portability.

## 5. Proof-of-concept acceptance checks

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
12. The provider can require an appropriate MFA method for staff without relying on SMS as the only factor.
13. The backend-for-frontend session works without sending provider tokens to browser storage.
14. A provider outage or network interruption does not create an authentication bypass; already-issued sessions follow the documented expiry and revocation rules.
15. The deployment region, data-processing terms, account export and deletion path are documented for the actual service operator.
16. Session lifetime, idle timeout, audit retention, account recovery and disabled-user behavior meet the Rakshak requirements on the exact plan being tested.

Passing these checks proves only that the provider can support a synthetic integration. It does not approve real accounts or live healthcare operations.

## 6. Integration boundary after selection

The expected relationship is:

1. The browser redirects to the provider for sign-in.
2. The provider authenticates the user and returns an OIDC response to the Rakshak backend.
3. The backend validates the response and maps the issuer and subject to a Rakshak person.
4. The backend creates its own opaque application session cookie.
5. Each API request resolves the current person, membership, resource relationship, consent and permission from server-side records.
6. The backend records security-relevant account and membership events in Rakshak's audit model.

Do not use the provider's user directory as the healthcare database. Do not use email as the permanent person identifier. Do not treat an ID token as a long-lived browser session or as proof of professional registration.

## 7. Sources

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
- [Auth0 pricing and plan limits](https://auth0.com/pricing)
- [Auth0 MFA factors and plan availability](https://auth0.com/docs/secure/multi-factor-authentication)
- [Clerk pricing and session limits](https://clerk.com/pricing)
- [Clerk MFA plan requirement](https://clerk.com/docs/guides/configure/auth-strategies/sign-up-sign-in-options)
- [Supabase pricing, MFA, backups and project pause limits](https://supabase.com/pricing)
- [Supabase Auth documentation](https://supabase.com/docs/guides/auth)
- [Supabase OAuth 2.1 server and OIDC flows](https://supabase.com/docs/guides/auth/oauth-server/oauth-flows)
- [Supabase third-party OIDC provider support](https://supabase.com/docs/guides/auth/third-party/overview)
- [Supabase self-hosting responsibilities](https://supabase.com/docs/guides/self-hosting)
- [authentik Docker Compose requirements](https://docs.goauthentik.io/install-config/install/docker-compose/)
- [ZITADEL production resource notes](https://zitadel.com/docs/self-hosting/manage/production)

Licensing notes are engineering research, not legal advice. Recheck each project's licence and feature entitlements against the exact release and deployment model before adoption.
