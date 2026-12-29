# Rakshak access-control matrix

Status: proposed baseline for the first synthetic healthcare backend. This is not an implemented permission system, partner approval or permission to use real patient information.

The root ARCHITECTURE.md defines the system boundaries. This matrix makes the first healthcare authorization rules more explicit so that they can become API policies and automated tests during Milestone 2.

## 1. Core rules

1. A login establishes an authenticated person account. It does not establish that person as a clinician, hospital employee, blood-service coordinator or pharmacist.
2. Every staff permission comes from an active membership in a verified organisation. Professional permissions also require the relevant credential or role verification process.
3. Every protected request is checked by the backend. Hiding a button or selecting a role in the browser is not authorization.
4. A user can access a record only through an allowed relationship: ownership, an active organisation membership, a documented assignment or a separately approved service task.
5. Patient consent and staff authorization are separate checks. Where both apply, both must pass.
6. The backend derives the acting person, organisation, role and permissions from the authenticated session and server-side records. It does not trust these values from request bodies, query strings or headers supplied by the browser.
7. Access is denied when the policy is missing, ambiguous, stale or cannot be evaluated.
8. A locally suspended person or revoked external identity link must not resolve to a protected application context, even if the external provider still recognizes the credentials.
9. Emergency Core is outside this healthcare permission matrix. Healthcare roles and service identities receive no access to Emergency Core records or dispatch-related topics.
10. A family or guardian relationship does not grant record access by itself. Dependent access requires a separate, current, scoped authorization that is checked by the backend.

## 2. Actor definitions

| Actor | Required condition | Notes |
| --- | --- | --- |
| Public visitor | No login | May read explicitly public directory and information only. |
| Patient | Authenticated person account | May act on their own requests and consent scopes. A login does not verify clinical identity or a request slip. |
| Guardian or authorized representative | Authenticated person account plus a verified, active and scoped guardian authorization for the specific dependent | Future actor only. A claimed parent relationship or family link is not enough. Each action must be within the recorded scope and effective period. |
| Blood coordinator | Active membership in a verified blood-service organisation, with the coordinator permission | Access is limited to that organisation's blood workflow and assigned records. |
| Hospital coordinator | Active membership in a verified hospital, with appointment-management permission | Access is limited to that hospital's facilities, slots and appointment requests. |
| Clinician | Verified professional status plus an active, relevant organisation or care relationship | Access requires a defined purpose and patient relationship; clinician status alone grants no broad access. |
| Pharmacy staff | Active membership in a verified pharmacy, with catalogue or approved workflow permission | Does not imply prescribing authority or access to general clinical history. |
| Organisation administrator | Explicit administrator membership for one organisation | Manages that organisation's memberships and settings, not platform-wide accounts or all patient data. |
| Platform operator | Explicit, limited platform operations permission | No default access to patient or clinical content. Operational support must use minimal metadata. |
| Service identity | Individually registered workload identity | No interactive human login. Access is limited to the specific database, topic and task it operates. |

A person may have more than one relationship. For example, a clinician may also use patient features. Keep one person account with separately granted memberships and permissions rather than creating unrelated accounts for each role.

## 3. First healthcare permission matrix

Legend: **Allow** means the actor may perform the action within the listed scope. **Conditional** means all stated relationship, consent, state and organisation checks must pass. **Deny** means the action is not granted by this role. **Later** means outside the first integrated blood-workflow milestone.

| Resource or action | Public | Patient | Blood coordinator | Hospital coordinator | Clinician | Pharmacy staff | Organisation admin | Platform operator | Service identity |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Read public provider directory | Allow | Allow | Allow | Allow | Allow | Allow | Allow | Allow | Conditional |
| Create own blood request | Deny | Allow | Deny | Deny | Deny | Deny | Deny | Deny | Deny |
| Read own blood request | Deny | Conditional | Deny | Deny | Deny | Deny | Deny | Deny | Deny |
| Read blood requests for an organisation | Deny | Deny | Conditional | Deny | Deny | Deny | Deny | Deny | Conditional |
| Acknowledge, route or hand over an organisation blood request | Deny | Deny | Conditional | Deny | Deny | Deny | Deny | Deny | Deny |
| Change a blood request's workflow status | Deny | Conditional | Conditional | Deny | Deny | Deny | Deny | Deny | Deny |
| Manage hospital appointment slots | Deny | Deny | Deny | Later | Deny | Deny | Deny | Deny | Deny |
| Create or view own appointment request | Deny | Later | Deny | Deny | Deny | Deny | Deny | Deny | Deny |
| Manage appointments for a hospital | Deny | Deny | Deny | Later | Deny | Deny | Deny | Deny | Deny |
| Read or update a patient clinical summary | Deny | Conditional | Deny | Deny | Later | Deny | Deny | Deny | Deny |
| Manage pharmacy catalogue | Deny | Deny | Deny | Deny | Deny | Later | Conditional | Deny | Conditional |
| Process a refill or dispensing workflow | Deny | Later | Deny | Deny | Later | Later | Deny | Deny | Deny |
| Manage organisation memberships | Deny | Deny | Deny | Deny | Deny | Deny | Conditional | Deny | Deny |
| Verify a professional credential or organisation | Deny | Deny | Deny | Deny | Deny | Deny | Deny | Conditional | Deny |
| Manage own consent choices | Deny | Allow | Deny | Deny | Deny | Deny | Deny | Deny | Deny |
| Read detailed audit records | Deny | Deny | Deny | Deny | Deny | Deny | Conditional | Conditional | Deny |
| Access Emergency Core records or dispatch topics | Deny | Deny | Deny | Deny | Deny | Deny | Deny | Deny | Deny |

### Conditional rules

- **Patient blood request access:** the patient may create a request for themselves and read only requests linked to their authenticated person account. The server must derive ownership; a typed patient reference is not proof of ownership.
- **Blood organisation queue:** coordinator membership must be active and verified. Every query and state change must be scoped to the coordinator's current organisation. Access must not extend to another blood organisation.
- **Coordinator actions:** acknowledgment, reassignment, handover, cancellation and closure must follow explicit server-side state-transition rules. A user may not change a record merely by submitting a new status value.
- **Patient cancellation:** permitted only in the states and circumstances approved for the workflow. The final rule must account for an alert that may already have been accepted by a provider or acted on by a coordinator. A sent alert cannot be recalled.
- **Service identities:** a worker may read only the references needed for its task and write only the delivery or processing result it owns. It must not act as a patient, coordinator or organisation administrator.
- **Audit access:** ordinary users do not browse internal audit records. Organisation administrators may receive a restricted view of their own organisation's administrative events; security operators may inspect security metadata under explicit permission. Neither role receives unrestricted access to clinical content through audit logs.
- **Professional access:** a clinician's access requires a current relationship, approved purpose and any applicable patient consent. A professional credential alone is not enough.

The Later entries are not implied permissions. They remain denied until a specific workflow, partner, data set, approval and permission policy are reviewed.

## 4. Organisation and record isolation

- Every organisation-owned record has one owning organisation identifier. Shared records must define their permitted recipient organisations explicitly.
- The backend resolves the active organisation context from the authenticated session and verifies current membership before querying or changing organisation-owned records.
- A client-supplied organisation identifier is a requested scope, not proof of membership.
- The API applies ownership and organisation filters before returning results. It does not fetch a broad record set and rely on the browser to hide other organisations' records.
- Use separate runtime database roles and module-owned repository methods. PostgreSQL row-level security may add defence in depth after the application policies and connection-pool behavior are tested.
- Do not allow one organisation administrator to invite, suspend or grant permissions in another organisation.
- Suspended or expired memberships take effect on the next protected request. Existing sessions must not preserve old staff permissions.
- A user holding multiple memberships must explicitly select an organisation context. The server validates that membership on every protected request.

## 5. Database-domain isolation

Database separation is part of the authorization boundary, not a replacement for resource-level authorization.

- Identity, person profile, organisation, clinical, blood, appointment, pharmacy, notification and audit data are owned by separate databases as defined in [DATABASE_BOUNDARIES.md](experiments/healthcare-ecosystem/DATABASE_BOUNDARIES.md).
- A runtime identity for one domain must not have credentials or grants to another domain's database. Do not use one shared application database account.
- The identity database resolves an authenticated identity to an opaque person UUID. It does not grant access to clinical, profile or organisation data by itself.
- Organisation membership and professional verification are checked through the organisation boundary. A clinician role or membership does not grant unrestricted clinical-record access.
- Clinical reads and writes require the relevant patient relationship, purpose, consent and clinical permission checks in addition to authentication.
- Cross-domain services use narrow APIs or versioned events. No direct database joins, cross-domain writes or cross-database foreign keys are allowed.
- If local development uses one PostgreSQL server for resource reasons, each domain still uses a separate logical database, migration set and runtime credential. This is not physical isolation and must not be represented as such.
- A database identifier or person UUID is only a reference. It is never authorization.

## 6. Dependent and guardian authorization

The application must distinguish a family relationship from permission to act for another person.

- A child has an independent person record and person UUID. A parent-based suffix or shared identifier is not an identity model.
- One dependent may have multiple guardians, and one guardian may be related to multiple dependants.
- A relationship record is descriptive evidence. It does not grant access to the dependent's account, profile, requests or health information.
- A separate guardian authorization must identify the guardian and dependent, specify each permitted action and data scope, record its review basis and effective dates, and support revocation and dispute handling.
- The backend must check that authorization for every protected request. Knowing or guessing the dependent's person ID is not sufficient.
- Do not assume that one guardian can remove another guardian or make every decision for a child. Authority and disputes require an approved partner and legal process.
- When a dependent becomes eligible to manage their own account, retain their existing person UUID and link their own login identity to it. Review guardian permissions under the applicable jurisdiction and service policy. Do not hard-code 18 as a universal legal threshold.
- The first blood workflow remains self-request only. A guardian cannot submit, view or manage a dependent's blood request through the current API. Such access is denied until the workflow, authority evidence, consent, patient-facing visibility and partner procedure are explicitly approved.
- A guardian must not receive access to unrelated records, all records of a household, or professional/organisation workspaces merely because of the relationship.

The detailed design is in [Person identity and guardian model](experiments/healthcare-ecosystem/PERSON_IDENTITY_AND_GUARDIAN_MODEL.md). No guardian routes, document-verification routes or document-number storage are implemented.

### Required deny tests before dependent workflows

| Test | Expected result |
| --- | --- |
| User claims to be a child's parent without a verified authorization | Deny |
| Guardian reads a dependent record outside the granted scope | Deny |
| Guardian authorization is expired, revoked or disputed | Deny |
| Guardian changes the dependent person ID in the request | Deny |
| Guardian tries to access another dependent not included in the authorization | Deny |
| One guardian attempts to change another guardian's authority without permission | Deny |
| Dependent establishes their own login and claims an existing person record | Preserve the existing person UUID; require controlled proof and account-linking checks |
| Two people submit the same document number | Flag for restricted review; do not automatically merge records |

## 7. Minimum authorization test set

Milestone 2 should include automated HTTP tests, not only unit tests of helper functions.

| Test | Expected result |
| --- | --- |
| Anonymous visitor reads public directory | Allow |
| Anonymous visitor reads a blood request by guessing its ID | Deny |
| Patient A reads Patient B's request | Deny |
| Patient changes a request's patient or organisation ID in the body | Reject or ignore the protected field; no ownership change |
| Patient submits a coordinator-only status transition | Deny |
| Blood coordinator reads a request belonging to another organisation | Deny |
| Blood coordinator's membership is suspended during an active session | Deny the next protected request |
| Hospital coordinator attempts to manage another hospital's slots | Deny |
| Clinician has a credential but no patient relationship or permitted purpose | Deny |
| Required patient consent is missing or revoked | Deny the consent-dependent access |
| Organisation administrator attempts to manage another organisation | Deny |
| Platform operator requests clinical content without a separately approved access process | Deny |
| Service identity attempts an interactive human action or unrelated database operation | Deny |
| User retries a create request after a timeout with the same idempotency key | Return the original result without duplicate creation |
| A denied access attempt occurs | Record a minimal security audit event without sensitive payload content |

Tests must include guessed and altered resource identifiers (IDOR), cross-organisation access, field over-posting, stale sessions, concurrent requests and missing consent. Each protected API route must have both allowed and denied cases before the route is considered complete.

## 8. Decisions still requiring evidence

This matrix is a safe starting point, not a substitute for partner procedures. Before live accounts are enabled, document:

- Who verifies each participating hospital, blood service, pharmacy and professional credential.
- Which identity proofing method is proportionate for patients and which actions require stronger verification.
- Whether a patient may submit a request for a relative and what authority or evidence is needed.
- Who may create a request on behalf of a patient and how that action is attributed.
- The exact patient cancellation, coordinator handover and organisation escalation rules.
- Which audit events are visible to each organisation and how retention and review work.
- Which local legal, privacy, professional and institutional requirements apply to the actual operator and data flows.

Until those decisions are approved, development and CI must use synthetic identities and records only.
