# Rakshak data classification

Status: proposed baseline for design and synthetic testing. These categories define handling requirements; they are not a legal classification or permission to collect real data.

## 1. Classification levels

| Level | Category | Examples | Minimum handling |
| --- | --- | --- | --- |
| C0 | Public | Approved notices, general service descriptions and public directory entries | Review before publication; no private identifiers or internal details |
| C1 | Internal operational | Facility configuration, slot capacity, service rosters and system status | Authenticated access, organisation scope, least privilege and controlled export |
| C2 | Personal | Display profile, contact details, communication preferences and account/profile references | Purpose limitation, restricted access, encryption, retention/deletion rules and access audit |
| C3 | Sensitive health and care | Blood requests, appointment details, encounters, clinical notes, observations, allergies, medication statements and health documents | Separate domain database, purpose/relationship/consent checks, narrow staff access, encryption, audit, controlled backup/restore and reviewed retention |
| C4 | Authentication and security secrets | Session token material, provider credentials, signing/encryption keys, recovery secrets, database passwords and privileged credentials | Never log or commit; protect in secret manager; hash tokens where possible; rotate/revoke; separate key and database administration |

A record inherits the highest classification of its contents. Notification and audit metadata may reveal care activity even when it contains only an opaque request identifier.

## 2. Domain mapping

- Identity: C2/C4. Keep identity links, account state and session metadata out of clinical and profile databases.
- Person profile: C2. Store only minimum display/contact information; do not use it as an authentication store.
- Organisation: C1/C2 and restricted verification metadata. Avoid copying staff personal details into public listings.
- Clinical records: C3. Apply the strictest application, operator, encryption, backup and review controls.
- Blood coordination: C3. A minimal request can reveal care activity; store only necessary workflow fields.
- Appointments: C3 where they reveal care seeking or clinical context; minimise purpose data.
- Pharmacy: C1/C2/C3 depending on whether records describe stock, an identifiable customer or medication fulfilment.
- Notifications: C2/C3 metadata. Use generic text and opaque references, not clinical payloads.
- Audit: classification follows event context, normally C2 or C3. Keep events minimal.
- Emergency Core: classify under its own safety and operational impact and keep separately owned.
- Object storage: inherit source classification; use private access, separate domain policies/keys and short-lived authorized delivery.

## 3. Handling rules

1. Collect the minimum information necessary for a defined workflow.
2. Do not use real patient or staff records in prototypes, screenshots, fixtures, tests or public issues.
3. Keep credentials, sessions, provider tokens and keys out of source control, browser storage and logs.
4. Encrypt sensitive data in transit and at rest. Separate encryption-key access from ordinary database credentials.
5. Use distinct runtime, migration, backup and administrator identities.
6. Restrict queries/exports by authenticated person, purpose, organisation and record relationship.
7. Do not place C3 information in Kafka, logs, analytics or notifications unless an approved use case proves necessity and receiver controls.
8. Define retention, deletion, backup retention, restoration and legal-hold handling before live data.
9. Audit sensitive reads, changes, exports and denied access without copying the sensitive payload.
10. De-identify or aggregate data before analytics and review re-identification risk.

## 4. First blood workflow

The synthetic blood workflow may use fictional opaque person, facility and blood-service IDs. It must not collect real patient names, phone numbers, blood groups, diagnoses, clinical history, hospital-slip images or document numbers. The slip is obtained outside the system and presented in person under the proposed workflow.

A request remains sensitive health/care information even when it stores only workflow metadata. Its database and staff queues must stay access-controlled and organisation-scoped.

## 5. Review gates

Before C2/C3 data is introduced, document the operator, purpose, data fields, source, recipients, applicable basis for the actual deployment, retention, deletion, backups, incident handling, access roles and data-subject contact. Obtain relevant partner, privacy, security and institutional review. Do not assume one country's rules apply universally.

Before C3 records are stored, complete a threat model, access-control tests, separate database deployment review, encryption/key review, backup restore exercise and incident response exercise.
