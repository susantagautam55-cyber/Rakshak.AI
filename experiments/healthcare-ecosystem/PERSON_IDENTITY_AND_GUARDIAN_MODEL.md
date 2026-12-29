# Person identity and guardian model

Status: proposed architecture for Milestone 0 review. This document does not add database tables, enable document collection or approve real-person data. Use fictional people and synthetic examples only.

## 1. Purpose

Rakshak needs to represent people consistently across healthcare features, regardless of whether they have a government identity document or an individual login account.

The application person record is the permanent internal reference. A sign-in identity, government document, organisation membership, professional credential and guardian relationship are separate records with separate purposes.

This model applies to Nepali citizens, foreign nationals, children and adults who do not currently have a government identity document. It must not make basic access to an approved healthcare service conditional on owning a passport or citizenship certificate.

## 2. The five separate concepts

| Concept | What it means | What it does not prove |
| --- | --- | --- |
| Person | One individual represented by a permanent Rakshak person UUID | Login control, nationality, legal identity or professional status |
| Login identity | An external account mapped to a person through its exact issuer and subject | Government identity or permission to use a staff workspace |
| Identity document | Optional government-issued evidence associated with a person | Login control, automatic document authenticity or professional qualification |
| Relationship | A recorded connection between two people, such as parent and child | Legal authority to access or act for the other person |
| Guardian authorization | A separately reviewed, scoped permission to perform specific actions for a dependent | Unrestricted access to every record or permanent authority |

Organisation membership, professional verification, patient consent and service authorization remain separate from all five concepts.

## 3. Permanent person identity

- Every individual receives their own opaque, system-generated person UUID.
- The UUID is not derived from a citizenship number, passport number, phone number, email address, date of birth or parent identifier.
- A person keeps the same UUID when they obtain a new document, change a name, move country, change login provider or become able to manage their own account.
- One person may have multiple verified login identities where account linking is explicitly approved. Each external identity remains unique by issuer and subject.
- A person does not need a login account to be represented in a permitted dependent-care workflow.
- Two people in one family always have separate person records.

### Local access status

The application needs a local access control that remains effective even if an
external provider continues to recognize a credential.

- `platform.person.access_status` is either `active` or `suspended`.
  Suspending a person blocks all linked external sign-in identities from
  resolving into a Rakshak session. It does not delete the person's record or
  historical references.
- `platform.identity_link.status` is either `active` or `revoked`.
  Revoking one external login identity blocks that link only. Other active
  identities mapped to the same person are not automatically revoked.
- The identity resolver reads these fields and fails closed before it loads
  memberships. Its restricted database role cannot change either status.
- No account-administration API or user-facing suspension process is
  implemented yet. Before live use, status changes need an authorized review
  process and an audit event that records the actor, reason category and time
  without copying credentials or identity-document contents into the log.
- Unknown, revoked and suspended local identities should produce the same
  generic external response so callers cannot use the sign-in API to discover
  whether a person or identity link exists.

These access states are not document-verification states and do not change a
person's UUID.

Do not create a parent-based identifier such as a parent's document number followed by a child letter or suffix. Such identifiers can expose family relationships, collide, change when a parent changes documents and incorrectly make one person's identity depend on another person's record. Family membership belongs in relationship records, not in person identifiers.

The existing `platform.person.id` and `platform.identity_link` design already follows the required separation. Preserve it.

## 4. Optional identity documents

### Supported document categories

The model may support Nepali citizenship documents, passports issued by any country and other government identity documents after the accepted types and verification methods are defined. Store the issuing country and document type explicitly. Do not assume document-number formats or validation rules are universal.

A document is optional unless a specific workflow has a documented, proportionate reason to require a particular level of identity verification. A missing document must not prevent a person record from existing.

### Proposed document record

A future `platform.person_document` record may contain:

- its own opaque document-record UUID and the Rakshak person UUID;
- controlled document type and issuing country;
- an encrypted document number only where retention is necessary;
- a keyed, non-reversible fingerprint for carefully controlled duplicate-candidate detection;
- verification status, relevant issue and expiry dates where applicable;
- creation, review and status timestamps; and
- a reference to the verification event history.

The final schema and retention rules must be reviewed before implementation. Do not add these fields to `platform.person`.

### Verification states

Use explicit states such as pending, verified, rejected, expired, revoked and needs review. No document record means no document has been supplied; do not create a fake or placeholder document number for a child.

Submitting a number is not verification. A format check is not verification. A successful login is not document verification. A document's status must be based on an approved process and must record how and when the check was made.

Verification methods may differ by document type and issuing country. Rakshak must not claim that it verifies every country's passports or citizenship documents until it has a reliable, approved method for each supported type.

### Protection of document data

- Do not use a document number as a login credential, URL, public identifier, database primary key or ordinary search field.
- Do not store a plain hash of a document number. Document numbers can have predictable formats and be guessed. If duplicate detection is justified, use a keyed fingerprint with its key kept outside the database and separate from encryption keys.
- Encrypt any retained number with authenticated encryption and managed keys outside the database. Define key rotation and recovery before real values are accepted.
- Do not return the full number in ordinary profile, patient, clinician, hospital or coordinator API responses.
- Do not put document numbers, document images or verification secrets in logs, analytics, Kafka events, notification payloads or general audit descriptions.
- Do not collect document images in the first implementation. If a later workflow genuinely requires an image, use separately controlled private storage, limited access, malware scanning, short-lived retrieval and an approved deletion schedule.
- Apply purpose-limited permissions to viewing, verifying, correcting, exporting and deleting document data. Record sensitive access in a minimal audit trail.

A document may help establish identity evidence, but it does not itself grant an organisation role, professional permission, patient-consent authority or guardian access.

### Duplicate handling

A matching fingerprint is a duplicate candidate, not proof that two accounts belong to the same person. Where duplicate detection is justified, calculate a versioned keyed fingerprint from the issuing country, document type and issuer-specific normalized number. Keep the fingerprint key outside the database and separate from encryption keys. Do not impose one global uniqueness constraint across document types or issuing countries: formats, replacement documents and issuer rules differ. Do not reveal whether another account has a matching document. Do not automatically merge person records, transfer records or disclose another account based only on a matching number.

Use a restricted review process that checks the document issuer, document type, current status and evidence available. Any approved merge must preserve audit history and maintain safe references from existing records. The exact merge and correction process remains to be designed.

## 5. Children and dependent people

A child is a person in their own right and receives their own permanent person UUID. The child does not need a passport, citizenship number, phone number or login account just to have a dependent profile where an approved service needs one.

The relationship model must support:

- one guardian being associated with more than one dependent;
- one dependent having more than one guardian;
- more than one relationship type, such as parent or legally appointed guardian;
- relationships that are pending, active, disputed, ended or revoked; and
- a change of guardian without changing the dependent's person UUID.

A future `platform.person_relationship` record should identify the two person records, relationship type, status, evidence or review basis where required, effective dates and the person or service that reviewed the relationship.

### Relationship is not permission

A person claiming to be a parent must not automatically receive access to the child's records. Biological or family relationship, legal guardianship and application permission are not interchangeable.

A separate `platform.guardian_authorization` record or equivalent policy-controlled grant must define:

- which dependent and guardian are involved;
- the permitted actions and data scopes;
- the evidence or review basis for the authorization;
- who approved it and when it becomes effective;
- expiry, review and revocation conditions; and
- the audit reference for changes to the authorization.

Possible scopes may include maintaining a dependent profile, submitting a specifically approved request on the dependent's behalf or viewing the result of that request. No guardian receives unrestricted access by default. Guardian status must never be inferred from a shared surname, address, phone number or document number.

The first blood-request workflow currently assumes the requesting person is the patient. Requests on behalf of a child or another dependent remain out of scope until the participating partner, applicable consent and authority rules, data visibility and audit requirements have been reviewed. The relationship model does not silently enable this feature.

## 6. Transition to independent account control

A dependent does not receive a new person record when they become eligible to manage an account. The existing person UUID remains the same.

The future transition process should:

1. establish the person's own login identity through the normal verified sign-in flow;
2. link that identity to the existing person record using a controlled account-claiming process;
3. offer document verification only where the person and workflow need it;
4. review guardian authorizations and update or end them according to the applicable law and approved service policy;
5. preserve the person's existing records and attributable history; and
6. notify affected parties only where the approved policy requires it.

Do not hard-code age 18 as a universal legal rule. The applicable age threshold, consent capacity, safeguarding duties and any continuing court or legal arrangement depend on the jurisdiction and the specific service. A birthday alone must not silently transfer authority or erase a valid legal arrangement.

## 7. Access control and audit requirements

- Every protected request is performed by an authenticated person or a narrowly scoped service identity.
- A guardian authorization is checked server-side for the exact dependent, action, purpose, current status and effective period.
- A dependent's record must not be returned merely because the caller knows its person UUID.
- Revoked or expired guardian authorization must take effect on the next protected request.
- A relationship or authorization change must be auditable without copying document numbers, document contents or unnecessary health information into the audit event.
- Document verification, guardian authorization and professional verification must use separate permissions and review procedures.
- Any emergency or exceptional access path requires its own narrowly scoped policy, reason capture, review and audit. It must not be inferred from a family relationship.

The access-control matrix must define both allowed and denied cases before dependent workflows are enabled. Tests must cover unrelated users, multiple guardians, revoked authority, expired authority, altered dependent identifiers and cross-person access.

## 8. Implementation order

1. Preserve the current person UUID and issuer-subject identity-link boundary.
2. Review this model with the access-control matrix and applicable privacy, legal and partner requirements.
3. Define relationship and guardian authorization policies, including who can verify evidence and how disputes are handled.
4. Define accepted document types, verification methods, encryption/key management, duplicate review, retention and deletion before designing document storage.
5. Add migrations only for a specific approved workflow, with dedicated permissions and row-level access tests.
6. Add fictional acceptance tests for account claiming, multiple guardians, relationship revocation, document status and duplicate-candidate review.
7. Keep real identity documents and dependent records out of development and CI until the required reviews and operating controls are approved.

## 9. Decisions still open

- Which document types and issuing countries can Rakshak reliably support?
- Which workflows genuinely require identity-document verification, and which should remain available without it?
- Who is allowed to verify documents, and what independent evidence can they use?
- Will Rakshak retain document numbers at all, or can a trusted verification result be retained instead?
- What retention and deletion periods apply to document numbers and verification evidence?
- How will guardian evidence, disputes, multiple guardians and revoked authority be handled?
- Which age, consent and safeguarding rules apply to each service and jurisdiction?
- Who can approve a duplicate-account correction or merge?

Until these decisions are resolved and reviewed, this remains a design model. It does not authorize document collection, real dependent accounts or live healthcare use.

## Related documents

- [Healthcare domain model](DOMAIN_MODEL.md)
- [Relational model](RELATIONAL_MODEL.md)
- [Database mapping](DATABASE_MAPPING.md)
- [Access-control matrix](../../ACCESS_CONTROL_MATRIX.md)
- [Sign-in and session security](SESSION_SECURITY.md)
- [Healthcare implementation plan](IMPLEMENTATION_PLAN.md)
- [Architecture](../../ARCHITECTURE.md)
